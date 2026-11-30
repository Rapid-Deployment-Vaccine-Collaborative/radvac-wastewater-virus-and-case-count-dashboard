import Dashboard from "./components/Dashboard";
import HeaderLogo from "./components/HeaderLogo";
import { parseWastewaterQuery, type SearchParams } from "./lib/share";

export default async function Home({ searchParams }: {
  searchParams: Promise<SearchParams>;
}) {
  const initial = parseWastewaterQuery(await searchParams);
  return (
    <>
      <header className="app-header">
        <HeaderLogo />
        <h1>Radvac Global Wastewater Virus Surveillance Dashboard</h1>
        <nav>
          <a href="/clinical">Clinical data</a>
          <a href="/sources">Sources</a>
        </nav>
      </header>
      <Dashboard initial={initial} />
    </>
  );
}
