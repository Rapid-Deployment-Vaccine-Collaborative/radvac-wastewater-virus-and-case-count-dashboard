// RaDVaC beaker mark with its white halo (copied from the RaDVaC website's
// radvac-logo-with-halo-logo-only.svg). Sized to sit in the header without changing its height.
// Links out to the RaDVaC website.
export default function HeaderLogo() {
  return (
    <a href="https://radvac.org" className="header-logo" aria-label="RaDVaC website (radvac.org)">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/radvac-logo-beaker-halo.svg" alt="RaDVaC" />
    </a>
  );
}
