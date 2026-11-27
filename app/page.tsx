import Dashboard from "./components/Dashboard";
import HeaderLogo from "./components/HeaderLogo";

export default async function Home({ searchParams }: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  return (
    <>
      <header className="app-header">
        <HeaderLogo />
        <h1>Global Wastewater Viral Surveillance</h1>
        <nav>
          <a href="/clinical">Clinical data</a>
          <a href="/coverage">Coverage</a>
        </nav>
      </header>
      <Dashboard initialView={view === "seasonal" ? "seasonal" : "trends"} />
    </>
  );
}
