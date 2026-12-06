import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FiMenu,
  FiX,
  FiChevronDown,
  FiMail,
  FiArrowRight,
} from "react-icons/fi";
import "../Css/Login.css";
import { EMAIL } from "../config/contacts";
import Logo from "../../components/Logo";
import SocialLinks from "../../components/SocialLinks";
import heroImage from "../assets/home/hero.webp";
import { useAuth } from "../../context/authProvider"; // <-- adjust path to your AuthProvider

/* ------------------------------------------------------------------ */
/*  EDIT ME: images and paths                                          */
/* ------------------------------------------------------------------ */
// Same image as the Home hero (src/assets/home/hero.webp, 1200 × 1500).
const HERO_IMAGE = heroImage;

const PATHS = {
  home: "/",
  contact: "#contact", // scrolls to the footer
  about: "#contact", // no About page yet: scrolls to the footer
  enroll: "/login",
  login: "/login",
  afterLogin: "/QuizSelection",
  completeProfile: "/complete-profile",
};

// Must match "OTP length" in Supabase Dashboard > Auth > Providers > Email.
const CODE_LENGTH = 8;
const RESEND_SECONDS = 30;

const NAV_ITEMS = [
  { label: "Home", to: "/" },
  { label: "About", to: PATHS.about },
  {
    label: "Features",
    items: [
      { label: "MCQ Practice", to: "/QuizSelection" },
      { label: "Video Lectures", to: "/videos" },
      { label: "Test History", to: "/history" },
    ],
  },
  {
    label: "Resources",
    items: [
      { label: "Notes", to: "/notes" },
      { label: "Routines", to: "/routines" },
    ],
  },
  { label: "Contact", to: PATHS.contact },
];

const FOOTER_QUICK_LINKS = [
  { label: "Home", to: "/" },
  { label: "About", to: PATHS.about },
  { label: "Features", to: "/features/1" },
  { label: "Contact", to: PATHS.contact },
];

const FOOTER_RESOURCES = [
  { label: "Notes", to: "/notes" },
  { label: "MCQs", to: "/QuizSelection" },
  { label: "Videos", to: "/videos" },
  { label: "Results", to: "/results" },
];


/* ------------------------------------------------------------------ */
/*  Small pieces                                                       */
/* ------------------------------------------------------------------ */

function SiteLogo({ size = 40 }) {
  return <Logo to={PATHS.home} size={size} tagline className="logo" />;
}

// Links whose `to` starts with "#" scroll to that id on this page (e.g. Contact -> footer).
function NavLink({ to, className, onClick, children }) {
  if (to.startsWith("#")) {
    return (
      <a
        href={to}
        className={className}
        onClick={(e) => {
          e.preventDefault();
          document.getElementById(to.slice(1))?.scrollIntoView({ behavior: "smooth" });
          onClick?.();
        }}
      >
        {children}
      </a>
    );
  }
  return <Link to={to} className={className} onClick={onClick}>{children}</Link>;
}

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const navRef = useRef(null);

  useEffect(() => {
    function handleClick(e) {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenDropdown(null);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  function closeAll() {
    setMenuOpen(false);
    setOpenDropdown(null);
  }

  return (
    <header className="navbar" ref={navRef}>
      <div className="navbar__inner">
        <SiteLogo />

        <nav
          className={`navbar__menu ${menuOpen ? "navbar__menu--open" : ""}`}
          aria-label="Main"
        >
          <ul className="navbar__list">
            {NAV_ITEMS.map((item) =>
              item.items ? (
                <li
                  key={item.label}
                  className={`navbar__item navbar__item--dropdown ${
                    openDropdown === item.label ? "navbar__item--open" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="navbar__link navbar__link--button"
                    aria-expanded={openDropdown === item.label}
                    onClick={() =>
                      setOpenDropdown(
                        openDropdown === item.label ? null : item.label
                      )
                    }
                  >
                    {item.label}
                    <FiChevronDown className="navbar__chevron" aria-hidden="true" />
                  </button>
                  <ul className="dropdown">
                    {item.items.map((sub) => (
                      <li key={sub.label}>
                        <Link to={sub.to} className="dropdown__link" onClick={closeAll}>
                          {sub.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ) : (
                <li key={item.label} className="navbar__item">
                  <NavLink to={item.to} className="navbar__link" onClick={closeAll}>
                    {item.label}
                  </NavLink>
                </li>
              )
            )}
          </ul>

          <div className="navbar__actions navbar__actions--menu">
            <Link to={PATHS.login} className="btn btn--outline" onClick={closeAll}>
              Login
            </Link>
            <Link to={PATHS.enroll} className="btn btn--solid" onClick={closeAll}>
              Enroll Now <FiArrowRight aria-hidden="true" />
            </Link>
          </div>
        </nav>

        <div className="navbar__actions navbar__actions--bar">
          <Link to={PATHS.login} className="btn btn--outline navbar__desktop-only">
            Login
          </Link>
          <Link to={PATHS.enroll} className="btn btn--solid navbar__desktop-only">
            Enroll Now <FiArrowRight aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="navbar__toggle"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <FiX /> : <FiMenu />}
          </button>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="footer" id="contact">
      <div className="footer__inner">
        <div className="footer__brand">
          <SiteLogo size={56} />
        </div>

        <div className="footer__col">
          <h3 className="footer__heading">Quick Links</h3>
          <ul className="footer__list">
            {FOOTER_QUICK_LINKS.map((l) => (
              <li key={l.label}>
                <NavLink to={l.to} className="footer__link">
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="footer__col">
          <h3 className="footer__heading">Resources</h3>
          <ul className="footer__list">
            {FOOTER_RESOURCES.map((l) => (
              <li key={l.label}>
                <Link to={l.to} className="footer__link">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="footer__col footer__col--contact">
          <h3 className="footer__heading">Get in Touch</h3>
          <a href={`mailto:${EMAIL}`} className="footer__email">
            <FiMail aria-hidden="true" /> {EMAIL}
          </a>
          <SocialLinks className="footer__socials" linkClassName="footer__social" />
        </div>

        <p className="footer__quote">Together towards a brighter medical future.</p>
      </div>

      <div className="footer__bottom">
        <span>© {new Date().getFullYear()} HighCareMentor. All rights reserved.</span>
        <span>Built with <span className="footer__heart">♥</span> for CEE Aspirants</span>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/*  Login page: step 1 = email, step 2 = code                          */
/* ------------------------------------------------------------------ */

export default function Login() {
  const navigate = useNavigate();
  const { user, loading, sendCode, verifyCode, authError, profileReady, needsProfile } = useAuth();

  const [step, setStep] = useState("email"); // "email" | "code"
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [localError, setLocalError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  // Already logged in (or just logged in): leave this page, via the profile form if
  // the name isn't set yet.
  useEffect(() => {
    if (user && profileReady)
      navigate(needsProfile ? PATHS.completeProfile : PATHS.afterLogin, { replace: true });
  }, [user, profileReady, needsProfile, navigate]);

  // Resend cooldown timer.
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const cleanEmail = email.trim().toLowerCase();
  const shownError = localError || authError || "";

  async function handleSendCode(e) {
    e.preventDefault();
    setLocalError("");

    if (!cleanEmail) return setLocalError("Enter your email.");
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail))
      return setLocalError("Enter a valid email address.");

    const ok = await sendCode(cleanEmail);
    if (ok) {
      setStep("code");
      setCode("");
      setCooldown(RESEND_SECONDS);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setLocalError("");

    if (code.length !== CODE_LENGTH)
      return setLocalError(`Enter the ${CODE_LENGTH}-digit code.`);

    // On success, onAuthStateChange sets `user` and the effect above navigates.
    await verifyCode(cleanEmail, code);
  }

  async function handleResend() {
    if (cooldown > 0 || loading) return;
    setLocalError("");
    const ok = await sendCode(cleanEmail);
    if (ok) {
      setCode("");
      setCooldown(RESEND_SECONDS);
    }
  }

  function handleChangeEmail() {
    setStep("email");
    setCode("");
    setLocalError("");
  }

  return (
    <div className="login-page">
      <Navbar />

      <main className="login-main">
        {/* Left: form */}
        <section className="login-panel">
          <div className="login-card">
            <h1 className="login-card__title">Login</h1>

            {step === "email" ? (
              <form className="login-form" onSubmit={handleSendCode} noValidate>
                <div className="field">
                  <label htmlFor="login-email" className="field__label">
                    Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    className={`field__input ${shownError ? "field__input--error" : ""}`}
                    placeholder="you@example.com"
                    autoComplete="email"
                    inputMode="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(shownError)}
                    disabled={loading}
                  />
                  {shownError && <p className="field__error">{shownError}</p>}
                </div>

                <button
                  type="submit"
                  className="btn btn--solid btn--block"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Sending code…
                    </>
                  ) : (
                    <>
                      Send code <FiArrowRight aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form className="login-form" onSubmit={handleVerify} noValidate>
                <p>
                  We sent a {CODE_LENGTH}-digit code to <strong>{cleanEmail}</strong>.
                  Check Spam if it is not in your inbox.
                </p>

                <div className="field">
                  <label htmlFor="login-code" className="field__label">
                    Code
                  </label>
                  <input
                    id="login-code"
                    type="text"
                    className={`field__input ${shownError ? "field__input--error" : ""}`}
                    placeholder={"0".repeat(CODE_LENGTH)}
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={CODE_LENGTH}
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))
                    }
                    aria-invalid={Boolean(shownError)}
                    disabled={loading}
                    autoFocus
                  />
                  {shownError && <p className="field__error">{shownError}</p>}
                </div>

                <button
                  type="submit"
                  className="btn btn--solid btn--block"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Verifying…
                    </>
                  ) : (
                    <>
                      Login <FiArrowRight aria-hidden="true" />
                    </>
                  )}
                </button>

                <div className="login-form__row">
                  <button
                    type="button"
                    className="login-form__forgot"
                    onClick={handleResend}
                    disabled={cooldown > 0 || loading}
                  >
                    {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
                  </button>
                  <button
                    type="button"
                    className="login-form__forgot"
                    onClick={handleChangeEmail}
                    disabled={loading}
                  >
                    Change email
                  </button>
                </div>
              </form>
            )}

            <p className="login-card__access">
              Don't have access?{" "}
              <NavLink to={PATHS.contact} className="login-card__access-link">
                Contact us
              </NavLink>
            </p>
          </div>
        </section>

        {/* Right: hero image */}
        <aside className="login-hero" aria-hidden={HERO_IMAGE ? undefined : "true"}>
          {HERO_IMAGE ? (
            <img src={HERO_IMAGE} alt="HighCareMentor scholarship holders" width={1200} height={1500} className="login-hero__img" />
          ) : (
            <div className="login-hero__placeholder">
              <strong>Hero image</strong>
              <span>800 × 900 px</span>
              <span>PNG (transparent) or JPG</span>
            </div>
          )}
        </aside>
      </main>

      <Footer />
    </div>
  );
}
