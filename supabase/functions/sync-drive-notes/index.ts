// Manually-triggered sync: walks the "HighCareMentor Notes" Google Drive
// tree (subject folders -> chapter folders -> PDF files) and upserts
// subject_aliases / chapter_aliases / drive_notes accordingly.
//
// Callers: the service role key, OR a logged-in user for whom
// public.is_admin() returns true (the Admin → Notes "Sync now" button).
// Each run is recorded in public.sync_runs.
//
// Changes from deployed v4: CORS + OPTIONS preflight, admin-user auth,
// sync_runs logging. The sync logic itself is unchanged.

import { createClient } from "npm:@supabase/supabase-js@2";

const DRIVE_ROOT_FOLDER_ID = Deno.env.get("DRIVE_ROOT_FOLDER_ID")!;
const GOOGLE_SERVICE_ACCOUNT_EMAIL = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_EMAIL")!;
const GOOGLE_PRIVATE_KEY = Deno.env.get("GOOGLE_PRIVATE_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const PDF_MIME = "application/pdf";
const FOLDER_MIME = "application/vnd.google-apps.folder";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  createdTime: string;
  modifiedTime: string;
}

function base64url(bytes: ArrayBuffer | string): string {
  const raw = typeof bytes === "string" ? bytes : String.fromCharCode(...new Uint8Array(bytes));
  return btoa(raw).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

// Google service-account JWT-bearer flow, signed with the Web Crypto API
// (no external auth library needed in the Deno edge runtime).
async function getGoogleAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: GOOGLE_SERVICE_ACCOUNT_EMAIL,
    scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claim))}`;

  const pemBody = GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n")
    .replace("-----BEGIN PRIVATE KEY-----", "")
    .replace("-----END PRIVATE KEY-----", "")
    .replace(/\s/g, "");
  const keyBytes = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(unsigned),
  );
  const jwt = `${unsigned}.${base64url(signature)}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error(`Google token exchange failed (${res.status}): ${await res.text()}`);
  }
  const body = await res.json();
  return body.access_token as string;
}

async function listChildren(accessToken: string, parentId: string): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: `'${parentId}' in parents and trashed = false`,
      fields: "nextPageToken, files(id,name,mimeType,createdTime,modifiedTime)",
      pageSize: "1000",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw new Error(`Drive list failed (${res.status}): ${await res.text()}`);
    const body = await res.json();
    files.push(...(body.files ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken);
  return files;
}

const previewUrl = (fileId: string) => `https://drive.google.com/file/d/${fileId}/preview`;

function decodeJwtRole(authHeader: string | null): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  try {
    const token = authHeader.slice("Bearer ".length);
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role ?? null;
  } catch {
    return null;
  }
}

// Returns { ok, userId }. Service role → ok. Otherwise the caller's own JWT
// must belong to a user for whom public.is_admin() is true.
async function authorize(authHeader: string | null): Promise<{ ok: boolean; userId: string | null }> {
  if (decodeJwtRole(authHeader) === "service_role") return { ok: true, userId: null };
  if (!authHeader) return { ok: false, userId: null };
  const asUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userErr } = await asUser.auth.getUser();
  if (userErr || !userData?.user) return { ok: false, userId: null };
  const { data: isAdmin, error } = await asUser.rpc("is_admin");
  return { ok: !error && isAdmin === true, userId: userData.user.id };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Use POST to trigger a sync." }, 405);

  const auth = await authorize(req.headers.get("Authorization"));
  if (!auth.ok) return json({ error: "Forbidden: admin only." }, 403);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const startedAt = new Date().toISOString();

  // Best effort: a logging failure must never fail the sync itself.
  const recordRun = async (ok: boolean, summary: unknown, error: string | null) => {
    const { error: logErr } = await supabase.from("sync_runs").insert({
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      ok,
      summary,
      error,
      triggered_by: auth.userId,
    });
    if (logErr) console.error("sync_runs insert failed:", logErr.message);
  };

  const summary = {
    notes_new: 0,
    notes_updated: 0,
    notes_unchanged: 0,
    notes_deactivated: 0,
    new_unmapped_subjects: 0,
    new_unmapped_chapters: 0,
    chapters_newly_empty: 0,
    chapters_newly_has_notes: 0,
    anomalies: {
      non_pdf_files: [] as { subject: string; chapter: string; name: string; mimeType: string }[],
      folders_deeper_than_2_levels: [] as { subject: string; chapter: string; name: string }[],
      subjects_with_zero_chapters: [] as string[],
    },
  };

  try {
    const accessToken = await getGoogleAccessToken();

    const [{ data: existingSubjectsData }, { data: existingChaptersData }, { data: existingNotesData }] =
      await Promise.all([
        supabase.from("subject_aliases").select("raw_subject"),
        supabase.from("chapter_aliases").select("raw_subject, raw_chapter, has_notes"),
        supabase.from("drive_notes").select("drive_file_id, pdf_name, raw_subject, raw_chapter, updated_at, is_active"),
      ]);

    const existingSubjects = new Set((existingSubjectsData ?? []).map((r) => r.raw_subject));
    const existingChapters = new Map(
      (existingChaptersData ?? []).map((r) => [`${r.raw_subject}::${r.raw_chapter}`, r]),
    );
    const existingNotes = new Map((existingNotesData ?? []).map((r) => [r.drive_file_id, r]));

    const touchedFileIds = new Set<string>();
    const nowIso = () => new Date().toISOString();

    const subjectFolders = (await listChildren(accessToken, DRIVE_ROOT_FOLDER_ID)).filter(
      (f) => f.mimeType === FOLDER_MIME,
    );

    for (const subjectFolder of subjectFolders) {
      const rawSubject = subjectFolder.name;

      if (!existingSubjects.has(rawSubject)) {
        await supabase.from("subject_aliases").insert({ raw_subject: rawSubject });
        existingSubjects.add(rawSubject);
        summary.new_unmapped_subjects++;
      }

      const chapterChildren = await listChildren(accessToken, subjectFolder.id);
      const chapterFolders = chapterChildren.filter((f) => f.mimeType === FOLDER_MIME);

      if (chapterFolders.length === 0) {
        summary.anomalies.subjects_with_zero_chapters.push(rawSubject);
      }

      for (const chapterFolder of chapterFolders) {
        const rawChapter = chapterFolder.name;
        const chapterKey = `${rawSubject}::${rawChapter}`;
        const existingChapter = existingChapters.get(chapterKey);
        if (!existingChapter) summary.new_unmapped_chapters++;

        // Upsert only identity/tracking fields — display_chapter/is_mapped
        // (manual edits) are never included, so they're never overwritten.
        await supabase.from("chapter_aliases").upsert(
          {
            raw_subject: rawSubject,
            raw_chapter: rawChapter,
            drive_folder_id: chapterFolder.id,
            updated_at: nowIso(),
          },
          { onConflict: "raw_subject,raw_chapter" },
        );

        const children = await listChildren(accessToken, chapterFolder.id);
        const pdfFiles = children.filter((f) => f.mimeType === PDF_MIME);
        const nonPdfFiles = children.filter((f) => f.mimeType !== PDF_MIME && f.mimeType !== FOLDER_MIME);
        const deeperFolders = children.filter((f) => f.mimeType === FOLDER_MIME);

        for (const f of nonPdfFiles) {
          summary.anomalies.non_pdf_files.push({ subject: rawSubject, chapter: rawChapter, name: f.name, mimeType: f.mimeType });
        }
        for (const f of deeperFolders) {
          summary.anomalies.folders_deeper_than_2_levels.push({ subject: rawSubject, chapter: rawChapter, name: f.name });
        }

        for (const file of pdfFiles) {
          touchedFileIds.add(file.id);
          const existingNote = existingNotes.get(file.id);

          if (!existingNote) {
            await supabase.from("drive_notes").insert({
              drive_file_id: file.id,
              raw_subject: rawSubject,
              raw_chapter: rawChapter,
              drive_folder_id: chapterFolder.id,
              pdf_name: file.name,
              preview_url: previewUrl(file.id),
              created_at: file.createdTime,
              updated_at: file.modifiedTime,
              last_synced_at: nowIso(),
              is_active: true,
            });
            summary.notes_new++;
            continue;
          }

          const unchanged =
            existingNote.is_active &&
            existingNote.pdf_name === file.name &&
            existingNote.raw_subject === rawSubject &&
            existingNote.raw_chapter === rawChapter &&
            new Date(existingNote.updated_at).getTime() === new Date(file.modifiedTime).getTime();

          if (unchanged) {
            await supabase.from("drive_notes").update({ last_synced_at: nowIso() }).eq("drive_file_id", file.id);
            summary.notes_unchanged++;
          } else {
            await supabase
              .from("drive_notes")
              .update({
                raw_subject: rawSubject,
                raw_chapter: rawChapter,
                drive_folder_id: chapterFolder.id,
                pdf_name: file.name,
                preview_url: previewUrl(file.id),
                updated_at: file.modifiedTime,
                last_synced_at: nowIso(),
                is_active: true,
              })
              .eq("drive_file_id", file.id);
            summary.notes_updated++;
          }
        }

        const hasNotesNow = pdfFiles.length > 0;
        const hadNotesBefore = existingChapter?.has_notes ?? false;
        if (hasNotesNow !== hadNotesBefore) {
          if (hasNotesNow) summary.chapters_newly_has_notes++;
          else summary.chapters_newly_empty++;
        }
        await supabase
          .from("chapter_aliases")
          .update({ has_notes: hasNotesNow, updated_at: nowIso() })
          .eq("raw_subject", rawSubject)
          .eq("raw_chapter", rawChapter);
      }
    }

    const toDeactivate = [...existingNotes.values()]
      .filter((r) => r.is_active && !touchedFileIds.has(r.drive_file_id))
      .map((r) => r.drive_file_id);

    if (toDeactivate.length > 0) {
      await supabase
        .from("drive_notes")
        .update({ is_active: false, last_synced_at: nowIso() })
        .in("drive_file_id", toDeactivate);
      summary.notes_deactivated = toDeactivate.length;
    }

    await recordRun(true, summary, null);
    return json(summary);
  } catch (err) {
    await recordRun(false, null, String(err));
    return json({ error: String(err) }, 500);
  }
});
