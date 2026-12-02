import { Link } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import "./AboutPages.css";

export function AboutPage() {
  const { theme } = useTheme();
  const imageTheme = theme === "dark" ? "dark" : "light";

  return (
    <div className="about-page">
      <header className="about-hero">
        <div className="wrap about-hero-grid">
          <div className="about-hero-copy">
            <h1>Who<br />We Are</h1>
            <p>Armature AI Labs is a makers’ lab where people learn to build, test and share physical AI.</p>
          </div>
          <figure className="about-hero-figure">
            <div className="about-hero-labels mono" aria-hidden="true">
              <span>Build benches</span><span>Robotics cell</span><span>Local compute</span><span>Demo area</span>
            </div>
            <img
              src={`/about/lab-${imageTheme}.webp`}
              width="1774"
              height="887"
              alt="Conceptual axonometric drawing of a shared physical AI lab with benches, robotics, compute and demo areas"
              fetchPriority="high"
            />
            <figcaption>Concept illustration · not a completed Armature AI Labs facility.</figcaption>
          </figure>
        </div>
      </header>

      <section className="about-process" aria-labelledby="about-process-title">
        <div className="wrap">
          <h2 id="about-process-title" className="sr-only">How the lab comes together</h2>
          <img
            className="about-process-art"
            src="/about/learn-build-gather.webp"
            width="2172"
            height="724"
            alt="Conceptual line illustration of people learning, building and gathering in a shared lab"
            loading="lazy"
          />
          <div className="about-process-grid">
            <article>
              <div className="about-process-mobile-art about-process-mobile-art-learn" aria-hidden="true" />
              <h3>Learn</h3>
              <p>Hands-on training for young builders, undergraduates, graduates and hobbyists.</p>
            </article>
            <article>
              <div className="about-process-mobile-art about-process-mobile-art-build" aria-hidden="true" />
              <h3>Build</h3>
              <p>Shared tools and planned local compute for testing AI in hardware, benchmarking and prototyping.</p>
            </article>
            <article>
              <div className="about-process-mobile-art about-process-mobile-art-gather" aria-hidden="true" />
              <h3>Gather</h3>
              <p>Co-working, demos, workshops and guidance for builders developing startups.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="about-values" aria-labelledby="about-values-title">
        <div className="wrap about-values-grid">
          <h2 id="about-values-title">What we<br />stand for</h2>
          <ol>
            <li>Learn with your hands.</li>
            <li>Make tools useful to more builders.</li>
            <li>Work in good company.</li>
            <li>Show what you build.</li>
          </ol>
        </div>
      </section>

      <section className="about-ambition" aria-labelledby="about-ambition-title">
        <div className="wrap about-ambition-grid">
          <div>
            <h2 id="about-ambition-title">Our ambition is to bring this kind of lab to Tier 1 and Tier 2 cities across India.</h2>
            <p>More builders should have a place to learn, find collaborators and test physical AI close to home.</p>
          </div>
          <figure>
            <img
              src={`/about/india-future-${imageTheme}.webp`}
              width="1254"
              height="1254"
              alt="Illustrative map of India with proposed future lab connections shown as open circles"
              loading="lazy"
            />
            <figcaption>Future ambition · routes and locations are illustrative.</figcaption>
          </figure>
        </div>
      </section>

      <div className="about-team-handoff">
        <Link className="wrap" to="/team"><span>Meet the Team</span><span aria-hidden="true">↗</span></Link>
      </div>
    </div>
  );
}

const founders = [
  {
    id: "sandeep",
    name: "Sandeep Devarapalli",
    previous: "Founder, Datazip · Scientist at ISRO",
    education: ["Aerospace Engineering, IIST", "MBA, IIM Calcutta"],
    linkedin: "https://www.linkedin.com/in/sandeepdevarapalli/",
    email: "sandeep@armatureailabs.com",
    phone: "+91-9748485583"
  },
  {
    id: "priyanka",
    name: "Priyanka Gupta",
    previous: "Founder, Helix · AVP at JP Morgan Chase",
    education: ["BSc (Hons) Mathematics, University of Delhi", "MBA, IMI New Delhi"],
    linkedin: "https://www.linkedin.com/in/priyanka-gpta/",
    email: "priyanka@armatureailabs.com"
  }
];

export function TeamPage() {
  return (
    <div className="team-page">
      <header className="wrap team-hero">
        <div>
          <h1>Meet the Team</h1>
          <p>The co-founders behind Armature AI Labs, a physical AI and robotics lab in HSR Layout, Bengaluru.</p>
        </div>
        <figure className="team-founders-photo">
          <img src="/about/founders-bengaluru-tech-summit.jpg" width="401" height="326"
            alt="Priyanka Gupta and Sandeep Devarapalli at the Armature AI Labs booth" />
          <figcaption>Bengaluru Tech Summit · November 2026</figcaption>
        </figure>
      </header>

      <section className="wrap team-founders" aria-label="Co-founders">
        {founders.map(founder => (
          <article className="team-founder" key={founder.id} aria-labelledby={`founder-${founder.id}`}>
            <h2 id={`founder-${founder.id}`}>{founder.name}</h2>
            <p className="team-role">Co-founder at Armature AI Labs</p>
            <p className="team-previous"><strong>Previously</strong> · {founder.previous}</p>
            <h3>Education</h3>
            <ul>{founder.education.map(item => <li key={item}>{item}</li>)}</ul>
            <div className="team-contact">
              <a href={founder.linkedin} aria-label={`View ${founder.name} on LinkedIn`}>LinkedIn <span aria-hidden="true">↗</span></a>
              <a href={`mailto:${founder.email}`}>{founder.email}</a>
              {founder.phone && <a href={`tel:${founder.phone.replaceAll("-", "")}`}>{founder.phone}</a>}
            </div>
          </article>
        ))}
      </section>

      <section className="team-story" aria-labelledby="team-story-title">
        <div className="wrap team-story-grid">
          <div>
            <h2 id="team-story-title">Why we built the lab</h2>
            <p>Bengaluru’s hardware builders already had a community to ask for advice and parts. What they needed was a shared place to put those ideas on a bench. Sandeep and Priyanka helped open that space in HSR Layout.</p>
            <Link to="/about">Who We Are <span aria-hidden="true">↗</span></Link>
          </div>
          <img src="/about/learn-build-gather.webp" width="2172" height="724" alt="Illustrative line drawing of builders learning, making and gathering" loading="lazy" />
        </div>
      </section>
    </div>
  );
}
