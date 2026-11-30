import {
  ArrowUpRight,
  Check,
  CheckCircle2,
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
    title: "Pick a specialist brief",
    detail:
      "Multi-step instructions for contact-rich tool use, assembly, or repair",
    tag: "Repair · Assembly · Benchwork",
    Icon: ClipboardList,
  },
  {
    num: "02",
    title: "Record hands-free",
    detail:
      "Capture fine-grained bimanual work on an Android head or chest mount",
    tag: "Hands & tools in frame · Consent logged",
    Icon: Video,
  },
  {
    num: "03",
    title: "Upload & get approved",
    detail:
      "Automated quality checks verify video, framing, and step completeness",
    tag: "Verified · Paid per session",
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
          <p className={styles.workflowKicker}>
            Specialized manipulation · Open to contributors
          </p>
          <h2 id="collector-network-title">Data collector network</h2>
          <p className={styles.collectorLead}>
            Robotics labs need more than household clips—they need fine-grained,
            tool-use manipulation data. We partner with technicians, makers, and
            field specialists to capture real electronics repair, hardware and
            furniture assembly, mechanical maintenance, and lab benchwork from a
            first-person view.
          </p>

          <ul className={styles.collectorPerks}>
            <li>
              <Smartphone aria-hidden="true" size={16} />
              <span>
                No robot needed—record with an Android phone head or chest mount
              </span>
            </li>
            <li>
              <CheckCircle2 aria-hidden="true" size={16} />
              <span>
                Focus on electronics repair, assembly, wiring, and tool-use work
              </span>
            </li>
            <li>
              <Wallet aria-hidden="true" size={16} />
              <span>
                Flexible sessions with transparent QA, paid per approved task
              </span>
            </li>
          </ul>

          <div className={styles.collectorActions}>
            <a className={styles.collectorJoinBtn} href={joinCollectorHref}>
              Join us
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
          aria-label="How a collector session works: pick a specialist brief, record hands-free, upload and get approved"
        >
          <div className={styles.collectorFlowHeader}>
            <span>HOW A SESSION WORKS</span>
            <span>3 simple steps</span>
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
