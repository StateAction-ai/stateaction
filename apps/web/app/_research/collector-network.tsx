import {
  ArrowUpRight,
  Check,
  ClipboardList,
  Smartphone,
  Video,
  Wallet,
} from "lucide-react";
import styles from "./research.module.css";

const joinCollectorHref =
  "mailto:contact@stateaction.ai?subject=Join%20the%20StateAction%20collector%20network&body=Location%20%2F%20time%20zone%3A%0A%0AAndroid%20phone%20model%3A%0A%0ATask%20specialties%20(electronics%20repair%2C%20hardware%20or%20furniture%20assembly%2C%20mechanical%20maintenance%2C%20lab%20benchwork%2C%20wiring%2Fkitting%2C%20etc.)%3A%0A%0AAvailability%20per%20week%3A%0A";

const STEPS = [
  {
    num: "01",
    title: "Pick a task",
    detail: "Multi-step instructions for repair, assembly, or other tool work",
    tag: "Repair · Assembly · Benchwork",
    Icon: ClipboardList,
  },
  {
    num: "02",
    title: "Record hands-free",
    detail:
      "Wear the phone on your head or chest and keep hands and tools in frame",
    tag: "Head or chest mount",
    Icon: Video,
  },
  {
    num: "03",
    title: "Upload for review",
    detail: "We review every upload by hand",
    tag: "Paid per approved task",
    Icon: Check,
  },
] as const;

export function CollectorNetwork() {
  return (
    <section
      id="collectors"
      className={`${styles.inner} ${styles.collectorSection}`}
      aria-labelledby="collector-network-title"
    >
      <div className={styles.collectorGrid}>
        <div className={styles.collectorCopy}>
          <h2 id="collector-network-title">Record for us</h2>
          <p className={styles.collectorLead}>
            We are hiring repair technicians to record hands-on work from a
            first-person view, such as electronics repair, hardware and
            furniture assembly, mechanical maintenance, and lab benchwork.
          </p>

          <ul className={styles.collectorPerks}>
            <li>
              <Smartphone aria-hidden="true" size={16} />
              <span>
                Record with an Android phone on a head or chest mount. No robot
                needed.
              </span>
            </li>
            <li>
              <Wallet aria-hidden="true" size={16} />
              <span>Flexible sessions</span>
            </li>
          </ul>

          <div className={styles.collectorActions}>
            <a className={styles.collectorJoinBtn} href={joinCollectorHref}>
              Apply to record
              <ArrowUpRight aria-hidden="true" size={16} />
            </a>
            <span className={styles.collectorNote}>
              Technicians, workshops &amp; regional teams welcome
            </span>
          </div>
        </div>

        <div
          role="region"
          className={styles.collectorFlowPanel}
          aria-label="How a session works: pick a task, record hands-free, upload for review"
        >
          <div className={styles.collectorFlowHeader}>
            <span>HOW A SESSION WORKS</span>
          </div>

          <ol className={styles.collectorSteps}>
            {STEPS.map(({ num, title, detail, tag, Icon }, index) => (
              <li
                key={num}
                className={styles.collectorStep}
                style={{ animationDelay: `${index * 2.4}s` }}
              >
                <div className={styles.collectorStepIcon} aria-hidden="true">
                  <Icon size={16} />
                </div>
                <div className={styles.collectorStepBody}>
                  <div className={styles.collectorStepHead}>
                    <span className={styles.collectorStepNum}>{num}</span>
                    <strong>{title}</strong>
                  </div>
                  <p>{detail}</p>
                  <span className={styles.collectorStepTag}>{tag}</span>
                </div>
              </li>
            ))}
          </ol>

          <div className={styles.collectorFlowBar} aria-hidden="true">
            <span />
          </div>
        </div>
      </div>
    </section>
  );
}
