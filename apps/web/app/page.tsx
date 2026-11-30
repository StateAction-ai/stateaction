import Link from "next/link";
import { Braces, Clapperboard } from "lucide-react";
import { BrandMark } from "../components/brand";
import { CollectorNetwork } from "./_research/collector-network";
import { PipelineDiagram } from "./_research/pipeline-diagram";
import { ResearchClip } from "./_research/research-clip";
import { SectionLink } from "./_research/section-link";
import styles from "./_research/research.module.css";

export const metadata = {
  title: "Egocentric data for robot learning | StateAction.ai",
  description:
    "Open-source Android capture and processing for egocentric video, with free setup and hosting for researchers. Request a free sample for your study.",
};

const repository = "https://github.com/StateAction-ai/stateaction";
const contact = "mailto:contact@stateaction.ai";
const setup = `${contact}?subject=StateAction%20stack%20setup&body=Lab%20and%20project%3A%0A%0AWhat%20we%20want%20to%20record%3A%0A%0AWhat%20we%20want%20to%20customize%3A%0A`;
const sample = `${contact}?subject=Free%20egocentric%20sample%20collection&body=Lab%20and%20project%3A%0A%0ATask%20and%20environment%3A%0A%0AOutputs%20needed%3A%0A%0AExpected%20volume%20if%20the%20sample%20fits%3A%0A`;

export default function HomePage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.inner}>
          <Link href="/" className={styles.brand}>
            <BrandMark onDark />
            StateAction.ai
          </Link>
          <nav aria-label="Research">
            <a
              href={repository}
              target="_blank"
              rel="noreferrer"
              className={styles.navGitLink}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                width="15"
                height="15"
                fill="currentColor"
              >
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
              </svg>
              GitHub
            </a>
            <SectionLink targetId="pipeline">Pipeline</SectionLink>
            <SectionLink targetId="collectors">Record for us</SectionLink>
            <SectionLink targetId="collection">Request data</SectionLink>
            <Link href="/login">Sign in</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={`${styles.inner} ${styles.heroGrid}`}>
            <div className={styles.heroIntro}>
              <h1>Open-source egocentric data pipeline</h1>
              <div>
                <p className={styles.lead}>
                  Run the pipeline yourself or have us collect the data. Review
                  action segments, captions, and estimated hand pose in the
                  browser.
                </p>
                <div className={styles.actions}>
                  <SectionLink className={styles.primary} targetId="stack">
                    Use the pipeline
                  </SectionLink>
                  <SectionLink
                    className={styles.secondary}
                    targetId="collection"
                  >
                    Request a free sample
                  </SectionLink>
                </div>
              </div>
            </div>
            <ResearchClip />
          </div>
        </section>

        <PipelineDiagram />

        <CollectorNetwork />

        <section
          className={`${styles.inner} ${styles.offers}`}
          aria-label="Ways to work with StateAction"
        >
          <article id="stack" className={styles.offer}>
            <Braces aria-hidden="true" size={29} />
            <h2>Use the open-source stack</h2>
            <p>
              The Android app, processing pipeline, and web review console are
              Apache-2.0. Segmentation and captioning use NVIDIA FLORA, which
              has a non-commercial research license.
            </p>
            <p className={styles.cost}>
              Free for researchers: we help you set it up and pay for hosting
              and infrastructure. GPU jobs run on your Modal account, so give us
              an access token during setup and pay only for your own usage. In
              our benchmark, segmentation and captioning used about $0.58 of GPU
              time per hour of video at Modal list prices. Model loading, CPU,
              and hand pose are extra.
            </p>
            <p className={styles.cost}>
              Commercial pipelines will run on our own models, trained from
              scratch, and will be charged per hour of uploaded video.
            </p>
            <div className={styles.cardActions}>
              <a href={repository}>View source on GitHub</a>
              <a href={setup}>Get setup help</a>
            </div>
          </article>
          <article id="collection" className={styles.offer}>
            <Clapperboard aria-hidden="true" size={29} />
            <h2>Have us collect the data</h2>
            <p>
              Tell us the tasks, environments, and outputs you need. We’ll plan
              a free sample for your study so you can judge the data.
            </p>
            <p className={styles.cost}>
              We are hiring repair technicians as collectors and can record more
              as we hire.
            </p>
            <div className={styles.cardActions}>
              <a href={sample}>Email us for a free sample</a>
            </div>
          </article>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.inner}>
          <Link href="/" className={styles.brand}>
            <BrandMark onDark />
            StateAction.ai
          </Link>
          <a href={contact}>contact@stateaction.ai</a>
        </div>
      </footer>
    </div>
  );
}
