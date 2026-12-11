import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  FiMenu,
  FiX,
  FiChevronDown,
  FiMail,
  FiArrowRight,
  FiCheckCircle,
  FiSun,
  FiHeart,
  FiPlay,
} from "react-icons/fi";
import {
  FaGraduationCap,
  FaCirclePlay,
  FaClipboardCheck,
  FaTrophy,
  FaFileLines,
  FaListCheck,
  FaTowerBroadcast,
  FaCalendarDays,
} from "react-icons/fa6";
import "../Css/Home.css";
import { EMAIL } from "../config/contacts";
import Logo from "../../components/Logo";
import SocialLinks from "../../components/SocialLinks";
import mountain from "../assets/mountain.png";
import topperImage1 from "../assets/topperimage1.png";
import topperImage2 from "../assets/topperimage2.png";
import topperImage3 from "../assets/topperimage3.png";
import topperImage4 from "../assets/topperimage4.png";
import topperImage5 from "../assets/topperimage5.png";
import sethscope from "../assets/sethscope.png";
import heroImage from "../assets/home/hero.webp";
import buildingSketch from "../assets/home/building.svg";
import leafBranch from "../assets/home/leaf-left.svg";

/* ================================================================== */
/*  EDIT ME: images                                                    */
/*  Files under /images/home/ go in public/images/home/. Until a file   */
/*  exists, its slot shows a dashed placeholder with the size wanted.  */
/*  w/h = the file's pixel size (it sets the aspect ratio).            */
/* ================================================================== */
const IMAGES = {
  hero: { src: heroImage, w: 1200, h: 1500, label: "Hero student image", eager: true },
  stethoscope: { src: sethscope, w: 1200, h: 1200, label: "Stethoscope" },
  building: { src: buildingSketch, w: 1200, h: 800, label: "Building sketch" },
  laptop: { src: "/images/home/platform.webp", w: 1800, h: 1120, label: "Platform screenshot" },
  mountain: { src: mountain, w: 678, h: 452, label: "Mountain" },
  leafLeft: { src: leafBranch, w: 240, h: 320, label: "Leaf left" },
  leafRight: { src: leafBranch, w: 240, h: 320, label: "Leaf right" },
};

// Put your demo / tour video file or URL here (mp4). Empty = placeholder popup.
const VIDEO_URL = "";

/* ================================================================== */
/*  EDIT ME: paths and text                                            */
/* ================================================================== */
const PATHS = {
  home: "/",
  login: "/login",
  enroll: "/login",
  startLearning: "/login",
  about: "#contact", // no About page yet: scrolls to the footer
};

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
  { label: "Contact", to: "#contact" },
];

const STRIP = [
  { Icon: FaGraduationCap, line1: "Expert-Curated", line2: "Study Materials" },
  { Icon: FaCirclePlay, line1: "High-Quality", line2: "Video Lectures" },
  { Icon: FaClipboardCheck, line1: "Intelligent", line2: "MCQ Practice" },
  { Icon: FaTrophy, line1: "Detailed", line2: "Performance Analysis" },
];

const WHY = [
  "Structured & Comprehensive Content",
  "Real Exam-Oriented Practice",
  "Track Your Progress",
  "Learn at Your Own Pace",
];

const ACTION_FEATURES = [
  {
    Icon: FaFileLines,
    title: "Notes & Resources",
    text: "Chapter-wise notes for every CEE subject, organised so you can revise a topic in minutes.",
    to: "/notes",
  },
  {
    Icon: FaCirclePlay,
    title: "Video Lectures",
    text: "Clear video lessons from expert mentors. Pause, replay and learn at your own pace.",
    to: "/videos",
  },
  {
    Icon: FaClipboardCheck,
    title: "MCQ Practice",
    text: "Practise exam-style questions by subject and chapter, or take a full CEE mock test.",
    to: "/QuizSelection",
  },
  {
    Icon: FaTowerBroadcast,
    title: "Live Tests",
    text: "Sit the same paper as everyone else, at the same time, and see where you rank.",
    to: "/QuizSelection?tab=live",
  },
  {
    Icon: FaCalendarDays,
    title: "Study Routines",
    text: "Follow a day-by-day routine so you always know what to study next.",
    to: "/routines",
  },
  {
    Icon: FaListCheck,
    title: "Track Progress",
    text: "Review every test you have taken, check your answers and see how you improve.",
    to: "/history",
  },
];

const STEPS = [
  { n: "01", title: "Get Started", text: "Contact us and enquire about enrollment." },
  { n: "02", title: "Get Access", text: "Receive your student account and unlock all features." },
  { n: "03", title: "Start Learning", text: "Explore resources, practice MCQs, and prepare with confidence." },
];

// Toppers shown in the "What Our Students Say" section, in display order.
// testimonial: "" = card shows only photo, name and ranks (no quote).
const TOPPERS = [
  {
    image: topperImage1,
    name: "Umang Joshi",
    ranks: ["MBBS Rank 49", "BDS Rank 18"],
    // TODO: paste testimonial here when received
    testimonial: "",
  },
  {
    image: topperImage2,
    name: "Utsav Joshi",
    ranks: ["MBBS Rank 345", "BDS Rank 49"],
    testimonial:
      "Thank you so much, HCM, for guiding me through my entrance preparation journey. Your constant support, patience, and belief in me kept me motivated even on the toughest days, and I was able to secure rank 345 in MBBS and rank 49 in BDS. I couldn't have navigated this stressful phase without your support and encouragement. And a special thanks to Omraj dai 🫶 for everyday guidance!",
  },
  {
    image: topperImage3,
    name: "Swagat Shrestha",
    ranks: ["MBBS Rank 286"],
    // TODO: paste testimonial here when received
    testimonial: "",
  },
  {
    image: topperImage4,
    name: "Dhananjay Bishwas",
    ranks: ["MBBS Rank 238"],
    // TODO: paste testimonial here when received
    testimonial: "",
  },
  {
    image: topperImage5,
    name: "Bhumika Subedi",
    ranks: ["B. Optometry Rank 24"],
    testimonial:
      "Thank you 🙏🏻 HighCareMentor team for supporting me throughout my CEE preparation journey 🙏🏻 It was so nice learning from you guys. Best part chai msg garda within seconds reply garnu hunxa. Hajur haru ko daily routine, quiz ra mock test le malai consistent rakhyo ✨🫶🏻 Maile SCHOLARSHIP paye 😀😋 Highly recommended for every CEE aspirant 💪🏻😀",
  },
];

const FOOTER_QUICK_LINKS = [
  { label: "Home", to: "/" },
  { label: "About", to: PATHS.about },
  { label: "Features", to: "/features/1" },
  { label: "Contact", to: "#contact" },
];

const FOOTER_RESOURCES = [
  { label: "Notes", to: "/notes" },
  { label: "MCQs", to: "/QuizSelection" },
  { label: "Videos", to: "/videos" },
  { label: "Results", to: "/results" },
];


/* ================================================================== */
/*  Reusable pieces                                                    */
/* ================================================================== */

// Shows the image when `src` is set and loads, otherwise a dashed placeholder with its size.
// Everything below the fold loads lazily; pass eager on the hero.
function ImageSlot({ image, alt = "", className = "" }) {
  const [failed, setFailed] = useState(false);
  if (image.src && !failed) {
    return (
      <img
        src={image.src}
        alt={alt}
        width={image.w}
        height={image.h}
        loading={image.eager ? "eager" : "lazy"}
        fetchPriority={image.eager ? "high" : undefined}
        decoding="async"
        className={`hm-slot hm-slot--img ${className}`}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div
      className={`hm-slot ${className}`}
      role="img"
      aria-label={`Placeholder: ${image.label}`}
      style={{ aspectRatio: `${image.w} / ${image.h}` }}
    >
      <span className="hm-slot__label">{image.label}</span>
      <span className="hm-slot__size">
        {image.w} × {image.h} px
      </span>
    </div>
  );
}

function HomeLogo({ size }) {
  return <Logo to={PATHS.home} size={size} tagline className="hm-logo" />;
}

function VideoModal({ onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="hm-modal" role="dialog" aria-modal="true" aria-label="Video" onClick={onClose}>
      <div className="hm-modal__box" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="hm-modal__close" aria-label="Close video" onClick={onClose}>
          <FiX />
        </button>
        {VIDEO_URL ? (
          <video className="hm-modal__video" src={VIDEO_URL} controls autoPlay />
        ) : (
          <div className="hm-modal__placeholder">
            <strong>Video placeholder</strong>
            <span>Set VIDEO_URL at the top of Home.jsx</span>
            <span>16:9 · MP4 recommended</span>
          </div>
        )}
      </div>
    </div>
  );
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
    <header className="hm-nav" ref={navRef}>
      <div className="hm-nav__inner">
        <HomeLogo size={48} />

        <nav className={`hm-nav__menu ${menuOpen ? "hm-nav__menu--open" : ""}`} aria-label="Main">
          <ul className="hm-nav__list">
            {NAV_ITEMS.map((item) =>
              item.items ? (
                <li
                  key={item.label}
                  className={`hm-nav__item hm-nav__item--dropdown ${
                    openDropdown === item.label ? "hm-nav__item--open" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="hm-nav__link hm-nav__link--button"
                    aria-expanded={openDropdown === item.label}
                    onClick={() => setOpenDropdown(openDropdown === item.label ? null : item.label)}
                  >
                    {item.label}
                    <FiChevronDown className="hm-nav__chevron" aria-hidden="true" />
                  </button>
                  <ul className="hm-dropdown">
                    {item.items.map((sub) => (
                      <li key={sub.label}>
                        <Link to={sub.to} className="hm-dropdown__link" onClick={closeAll}>
                          {sub.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              ) : (
                <li key={item.label} className="hm-nav__item">
                  <NavLink
                    to={item.to}
                    className={`hm-nav__link ${item.label === "Home" ? "hm-nav__link--active" : ""}`}
                    onClick={closeAll}
                  >
                    {item.label}
                  </NavLink>
                </li>
              )
            )}
          </ul>

          <div className="hm-nav__actions hm-nav__actions--menu">
            <Link to={PATHS.login} className="hm-btn hm-btn--outline" onClick={closeAll}>
              Login
            </Link>
            <Link to={PATHS.enroll} className="hm-btn hm-btn--solid" onClick={closeAll}>
              Enroll Now <FiArrowRight aria-hidden="true" />
            </Link>
          </div>
        </nav>

        <div className="hm-nav__actions hm-nav__actions--bar">
          <Link to={PATHS.login} className="hm-btn hm-btn--outline hm-nav__desktop-only">
            Login
          </Link>
          <Link to={PATHS.enroll} className="hm-btn hm-btn--solid hm-nav__desktop-only">
            Enroll Now <FiArrowRight aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="hm-nav__icon-btn hm-nav__toggle"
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
    <footer className="hm-footer" id="contact">
      <div className="hm-footer__inner">
        <div className="hm-footer__brand">
          <HomeLogo size={64} />
        </div>

        <div className="hm-footer__col">
          <h3 className="hm-footer__heading">Quick Links</h3>
          <ul className="hm-footer__list">
            {FOOTER_QUICK_LINKS.map((l) => (
              <li key={l.label}>
                <NavLink to={l.to} className="hm-footer__link">
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>

        <div className="hm-footer__col">
          <h3 className="hm-footer__heading">Resources</h3>
          <ul className="hm-footer__list">
            {FOOTER_RESOURCES.map((l) => (
              <li key={l.label}>
                <Link to={l.to} className="hm-footer__link">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="hm-footer__col hm-footer__col--contact">
          <h3 className="hm-footer__heading">Get in Touch</h3>
          <a href={`mailto:${EMAIL}`} className="hm-footer__email">
            <FiMail aria-hidden="true" /> {EMAIL}
          </a>
          <SocialLinks className="hm-footer__socials" linkClassName="hm-footer__social" />
        </div>

        <p className="hm-footer__quote">
          Together towards a brighter medical future. <FiHeart aria-hidden="true" />
        </p>
      </div>

      <div className="hm-footer__bottom">
        <span>© {new Date().getFullYear()} HighCareMentor. All rights reserved.</span>
        <span>
          Built with <span className="hm-footer__heart">♥</span> for CEE Aspirants
        </span>
      </div>
    </footer>
  );
}

/* ================================================================== */
/*  Page                                                               */
/* ================================================================== */
export default function Home() {
  const [videoOpen, setVideoOpen] = useState(false);

  return (
    <div className="hm-page">
      <Navbar />

      <main>
        {/* ---------------- Hero ---------------- */}
        <section className="hm-section hm-hero">
          <div className="hm-container hm-hero__grid">
            <div className="hm-stack hm-hero__text">
              <span className="hm-badge">CEE Preparation Platform ◆</span>
              <h1 className="hm-hero__title">
                Prepare Smarter.
                <br />
                Practice Better.
                <br />
                <span className="hm-hero__title-accent">Aim Higher.</span>
              </h1>
              <p className="hm-hero__sub">
                Everything you need to prepare for Nepal's Medical Entrance Examination, in one place.
              </p>
              <div className="hm-hero__cta">
                <Link to={PATHS.startLearning} className="hm-btn hm-btn--solid hm-btn--lg">
                  Start Learning <FiArrowRight aria-hidden="true" />
                </Link>
                {VIDEO_URL && (
                  <button type="button" className="hm-btn hm-btn--outline hm-btn--lg" onClick={() => setVideoOpen(true)}>
                    <FiPlay aria-hidden="true" /> Watch Demo
                  </button>
                )}
              </div>
              <div className="hm-trusted">
                <div className="hm-avatars">
                  {/* Our real toppers (first four from TOPPERS below). */}
                  {TOPPERS.slice(0, 4).map((t) => (
                    <ImageSlot key={t.name} image={{ src: t.image, w: 80, h: 80 }} alt={t.name}
                      className="hm-avatar hm-slot--small" />
                  ))}
                </div>
                <p className="hm-trusted__text">
                  <strong>200+ students impacted</strong>
                  <span>CEE Aspirants</span>
                </p>
              </div>
            </div>

            <div className="hm-hero__media">
              <ImageSlot image={IMAGES.hero} alt="Student preparing for the CEE" className="hm-hero__img" />
            </div>
          </div>
        </section>

        {/* ---------------- Feature strip ---------------- */}
        <section className="hm-section hm-container">
          <ul className="hm-strip">
            {STRIP.map(({ Icon, line1, line2 }) => (
              <li key={line2} className="hm-strip__item">
                <Icon className="hm-strip__icon" aria-hidden="true" />
                <span className="hm-strip__text">
                  {line1}
                  <br />
                  {line2}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* ---------------- About + Why choose us ---------------- */}
        <section className="hm-section hm-container hm-about">
          <div className="hm-stack hm-about__text">
            <p className="hm-eyebrow">About HighCareMentor</p>
            <h2 className="hm-h2 hm-about__title">Your CEE Preparation, Organised in One Place</h2>
            <p className="hm-about__body">
              HighCareMentor is a modern learning platform designed for Class 11 &amp; 12 students preparing for the
              CEE. We combine expert guidance, structured resources and smart practice tools to help you achieve your
              medical dream.
            </p>
            <NavLink to={PATHS.about} className="hm-btn hm-btn--solid">
              Know More <FiArrowRight aria-hidden="true" />
            </NavLink>
          </div>

          <div className="hm-about__stetho">
            <ImageSlot image={IMAGES.stethoscope} alt="" />
          </div>

          <div className="hm-why">
            <ImageSlot image={IMAGES.building} alt="" className="hm-why__bg" />
            <div className="hm-why__content">
              <h3 className="hm-why__title">
                <FiSun aria-hidden="true" /> Why Choose Us?
              </h3>
              <ul className="hm-why__list">
                {WHY.map((text) => (
                  <li key={text} className="hm-why__item">
                    <FiCheckCircle aria-hidden="true" />
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ---------------- See it in action ---------------- */}
        <section className="hm-section hm-container">
          <div className="hm-action">
            <div className="hm-stack hm-action__text">
              <p className="hm-eyebrow hm-eyebrow--light">See It in Action</p>
              <h2 className="hm-h2 hm-action__title">Explore the HighCareMentor Learning Experience</h2>
              <p className="hm-action__sub">
                From notes to mock tests — see how easy and effective your preparation can be.
              </p>
              {VIDEO_URL && (
                <button type="button" className="hm-btn hm-btn--white" onClick={() => setVideoOpen(true)}>
                  Watch Platform Tour <FiPlay aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Platform screenshot / tour video: hidden for now. To bring it back, uncomment this
                block and change `.hm-action` to 3 columns in Home.css (see the note there).
            <div className="hm-action__media">
              <ImageSlot image={IMAGES.laptop} alt="HighCareMentor dashboard" />
              {VIDEO_URL && (
                <button
                  type="button"
                  className="hm-action__play"
                  aria-label="Play platform tour"
                  onClick={() => setVideoOpen(true)}
                >
                  <FiPlay />
                </button>
              )}
            </div>
            */}

            <ul className="hm-action__features">
              {ACTION_FEATURES.map(({ Icon, title, text, to }) => {
                const content = (
                  <>
              <Icon className="hm-action__feature-icon" aria-hidden="true" />
           <div>
          <h3 className="hm-action__feature-title">{title}</h3>
          <p className="hm-action__feature-text">{text}</p>
         </div>
          </>
  );
  return (
    <li key={title} className="hm-action__feature">
      {to ? <Link to={to} className="hm-action__feature-link">{content}</Link> : content}
    </li>
  );
})}
            </ul>
          </div>
        </section>

        {/* ---------------- Steps ---------------- */}
        <section className="hm-section hm-container hm-steps">
          <h2 className="hm-h3 hm-steps__heading">Start Your Preparation in Three Simple Steps</h2>
          <div className="hm-steps__row">
            <ol className="hm-steps__list">
              {STEPS.map((s, i) => (
                <li key={s.n} className="hm-step">
                  <span className="hm-step__num">{s.n}</span>
                  <div>
                    <h3 className="hm-step__title">{s.title}</h3>
                    <p className="hm-step__text">{s.text}</p>
                  </div>
                  {i < STEPS.length - 1 && <FiArrowRight className="hm-step__arrow" aria-hidden="true" />}
                </li>
              ))}
            </ol>
            <p className="hm-script">
              Your Success
              <br />
              Our Priority
            </p>
          </div>
        </section>

        {/* ---------------- Testimonials ---------------- */}
        <section className="hm-section hm-container hm-testi">
          <ImageSlot image={IMAGES.leafLeft} alt="" className="hm-testi__leaf hm-testi__leaf--left" />
          <ImageSlot image={IMAGES.leafRight} alt="" className="hm-testi__leaf hm-testi__leaf--right" />

          <h2 className="hm-h3 hm-testi__heading">What Our Students Say</h2>
          <div className="hm-testi__grid">
            {TOPPERS.map((t) => (
              <figure key={t.name} className="hm-testi__card">
                <ImageSlot
                  image={{ src: t.image, w: 112, h: 112 }}
                  alt={`${t.name} – HighCareMentor topper`}
                  className="hm-testi__avatar hm-slot--small"
                />
                <div>
                  {t.testimonial && <blockquote className="hm-testi__quote">“{t.testimonial}”</blockquote>}
                  <figcaption className="hm-testi__who">
                    <strong>– {t.name}</strong>
                    {t.ranks.map((rank) => (
                      <span key={rank}>{rank}</span>
                    ))}
                  </figcaption>
                </div>
              </figure>
            ))}

            <div className="hm-impact">
              <FaTrophy className="hm-impact__icon" aria-hidden="true" />
              <p className="hm-impact__title">Our Impact</p>
              <p className="hm-impact__number">200+</p>
              <p className="hm-impact__label">Students Impacted</p>
            </div>
          </div>
        </section>

        {/* ---------------- CTA banner ---------------- */}
        <section className="hm-section hm-container">
          <div className="hm-cta">
            <img src={IMAGES.mountain.src} alt="" width={IMAGES.mountain.w} height={IMAGES.mountain.h}
              loading="lazy" decoding="async" className="hm-cta__img" />
            <div className="hm-cta__text">
              <h2 className="hm-cta__title">Ready to Begin Your CEE Preparation?</h2>
              <p className="hm-cta__sub">Join 200+ students preparing with us.</p>
            </div>
            <Link to={PATHS.enroll} className="hm-btn hm-btn--white hm-btn--lg">
              Enroll Now <FiArrowRight aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <Footer />

      {videoOpen && <VideoModal onClose={() => setVideoOpen(false)} />}
    </div>
  );
}