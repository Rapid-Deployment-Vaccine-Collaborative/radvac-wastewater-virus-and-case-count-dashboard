"""Download official public reference data, retaining immutable NZ revisions."""
from pathlib import Path
import json,urllib.request,concurrent.futures
ROOT=Path(__file__).resolve().parent/'sources'
ROOT.mkdir(exist_ok=True)
def get(url,path):
    if not path.exists():
        with urllib.request.urlopen(url) as r: path.write_bytes(r.read())
get('https://api.github.com/repos/ESR-NZ/covid_in_wastewater/commits?path=data/sites.csv&per_page=100',ROOT/'nz-sites-commits.json')
commits=json.loads((ROOT/'nz-sites-commits.json').read_text())
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
    list(pool.map(lambda c:get(f"https://raw.githubusercontent.com/ESR-NZ/covid_in_wastewater/{c['sha']}/data/sites.csv",ROOT/f"nz-sites-{c['sha']}.csv"),commits))
for year in (2025,2021):
    get(f'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/{year}_Gazetteer/{year}_Gaz_counties_national.zip',ROOT/f'us-counties-{year}.zip')
print('Downloaded',len(commits),'NZ metadata revisions and Census 2025/2021 county files.')
