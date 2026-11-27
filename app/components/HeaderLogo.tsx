import Link from "next/link";

// RaDVaC beaker mark with its white halo (copied from the RaDVaC website's
// radvac-logo-with-halo-logo-only.svg). Sized to sit in the header without changing its height.
export default function HeaderLogo() {
  return (
    <Link href="/" className="header-logo" aria-label="RaDVaC — home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/radvac-logo-beaker-halo.svg" alt="RaDVaC" />
    </Link>
  );
}
