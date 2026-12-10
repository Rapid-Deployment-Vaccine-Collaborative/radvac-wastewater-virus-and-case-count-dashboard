import type { Metadata } from "next";
import Link from "next/link";
import HeaderLogo from "../components/HeaderLogo";

export const metadata: Metadata = {
  title: "About the Units — Radvac Global Wastewater Virus Surveillance Dashboard",
  description:
    "How to read the wastewater trend charts: within-site activity (0–100 percentile) versus source units, and the limits of each.",
};

export default function UnitsPage() {
  return (
    <>
      <header className="app-header">
        <HeaderLogo />
        <h1>About the Units</h1>
        <nav>
          <Link href="/">Wastewater data</Link>
          <Link href="/clinical">Clinical data</Link>
          <Link href="/sources">Sources</Link>
        </nav>
      </header>

      <main className="content prose">
        <p>
          The wastewater trend chart has two y-axis modes: <strong>within-site activity</strong>{" "}
          (the default) and <strong>source units</strong>. Each answers a different question, and
          each can mislead in its own way.
        </p>

        <section id="within-site-activity">
          <h2>Within-site activity (0–100)</h2>
          <ol>
            <li>
              <strong>Each site is scored against its own past.</strong> Every sample from a
              treatment plant is ranked against all the samples that same plant has ever reported
              for that virus. A reading of 80 means the sample was higher than about 80% of that
              site&apos;s own history. 0 is its lowest reading ever and 100 is its highest.
            </li>
            <li>
              <strong>Then the sites are averaged.</strong> For each week, the chart takes the mean
              of those per-site scores across the region or country you&apos;re looking at.
            </li>
          </ol>

          <h3>Why not just plot the raw numbers?</h3>
          <p>
            Raw concentrations can&apos;t be compared across sites. Plants differ in size, sewage
            dilution and lab methods, and each country reports in different units. A big-city plant
            and a rural one can differ by 100× for reasons that have nothing to do with how much
            virus is going around. Ranking each site against itself removes those differences, so
            the chart shows whether things are high or low <em>for that place</em>.
          </p>

          <h3>Things to keep in mind</h3>
          <ul>
            <li>
              <strong>It&apos;s a rank, not an amount.</strong> A score of 80 does not mean 80% of
              the site&apos;s peak; it means higher than 80% of its readings. Going from 80 to 90
              might be a doubling in concentration or a small change, depending on how that
              site&apos;s readings are spread out.
            </li>
            <li>
              <strong>The scale is relative, not absolute.</strong> A national 70 means sites are on
              average in the upper part of their own range. It doesn&apos;t say how many people are
              infected, and it can&apos;t tell you whether this wave is bigger in absolute terms than
              one in another country.
            </li>
            <li>
              <strong>&ldquo;History&rdquo; means the site&apos;s whole record.</strong> A site that
              only started reporting recently has a short baseline, so its scores are less settled.
            </li>
          </ul>
        </section>

        <section id="source-units">
          <h2>Source units</h2>
          <p>
            The <strong>Source units</strong> toggle shows the measured values instead: for each
            week, the median across reporting sites of each site&apos;s value, in the units the
            source publishes (for example, copies per person per day). This keeps the real scale,
            but it has its own pitfalls:
          </p>
          <ul>
            <li>
              <strong>The set of sites keeps changing.</strong> The national line is a median across
              whichever sites reported that week. When hundreds of US sites joined or dropped out
              (NWSS grew a lot in 2022, and funding changes have cut sites since), the median shifts
              even if the virus didn&apos;t. Within-site activity is mostly immune to this, because
              each site is scored against itself.
            </li>
            <li>
              <strong>Countries can&apos;t be compared.</strong> Canada, the US, New Zealand,
              the Netherlands, France, Germany, Belgium, Switzerland, Denmark, Sweden, Scotland and Colorado report different measures on different scales, so each line gets its own axis. Two
              lines at the same height can mean completely different things, so compare shapes, not
              heights, across countries.
            </li>
            <li>
              <strong>Lab methods differ.</strong> Sites use different extraction and PCR methods,
              so a site&apos;s raw level partly reflects its lab. A median across sites mixes all of
              that together.
            </li>
            <li>
              <strong>The numbers are hard to read.</strong> &ldquo;22 million copies/person/day&rdquo;
              tells most people little on its own, while a 0–100 scale reads as low, medium or high.
            </li>
          </ul>
        </section>

        <section>
          <h2>Which should I use?</h2>
          <p>
            For &ldquo;is it going up?&rdquo; and &ldquo;is it high compared with normal?&rdquo;,
            use within-site activity, the default. Use source units when you want the actual
            measured magnitude within a single country, keeping the caveats above in mind.
          </p>
          <p>
            <Link href="/">← Back to the dashboard</Link>
          </p>
        </section>
      </main>
    </>
  );
}
