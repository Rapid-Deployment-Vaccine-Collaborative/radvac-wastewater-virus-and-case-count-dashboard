"""Audit all raw sites, verify official NZ points, and build honest US county fallbacks.
Run extract-inventory.cjs and download-inventory-sources.py first. No app data changed.
"""
import csv,json,re,collections,zipfile,io,unicodedata,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parent
REPO=ROOT.parent.parent
DATE='2026-10-04'
def save(name,data):(ROOT/name).write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
raw=json.loads((ROOT/'raw-metadata-variants.json').read_text())
maprows=json.loads((REPO/'public/aggregates/sites.json').read_text())
mapped=collections.defaultdict(list)
for r in maprows:mapped[r['site_id']].append(r['pathogen'])
groups=collections.defaultdict(list)
for r in raw:groups[r['site_id']].append(r)
allsite=[]
for site_id,vs in sorted(groups.items()):
 latest=max(r['latest_date'] for r in vs)
 candidates=[r for r in vs if r['latest_date']==latest]
 # Retain every metadata variant and flag ties; deterministic choice never hides conflict.
 r=sorted(candidates,key=lambda r:json.dumps(r,sort_keys=True))[0]
 site={**{k:r[k] for k in ('site_id','site_name','country','admin1','admin2')},'first_date':min(r['first_date'] for r in vs),'latest_date':latest,'pathogens':sorted({p for r in vs for p in r['pathogens']}),'mapped_pathogens':sorted(mapped[site_id]),'currently_mapped':site_id in mapped and bool(mapped[site_id]),'raw_coordinate_pairs':sorted({(r['lat'],r['lon']) for r in vs if r['lat'] is not None and r['lon'] is not None}),'metadata_variant_count':len(vs),'latest_metadata_tie':len(candidates)>1,'metadata_variants':vs}
 if not site['currently_mapped']:site['map_omission_reason']='No raw coordinate and no matching region centroid; see ingestion/lib/site-markers.ts'
 allsite.append(site)
commits=json.loads((ROOT/'sources/nz-sites-commits.json').read_text())
nzhistory=collections.defaultdict(list); excluded=[]
for c in commits:
 path=ROOT/f"sources/nz-sites-{c['sha']}.csv"
 content=path.read_text(encoding='utf-8-sig')
 if '<<<<<<<' in content or '>>>>>>>' in content:
  excluded.append(c['sha']);continue
 for r in csv.DictReader(io.StringIO(content)):
  try: lat,lon=float(r['Latitude']),float(r['Longitude'])
  except (ValueError,KeyError):continue
  if not (-48<lat<-33 and 165<lon<180):continue
  nzhistory[r['SampleLocation']].append({'lat':lat,'lon':lon,'site_name':r['DisplayName'],'admin1':r['Region'],'sha':c['sha'],'source_revision_date':c['commit']['committer']['date'],'source_url':f"https://github.com/ESR-NZ/covid_in_wastewater/blob/{c['sha']}/data/sites.csv"})
current={r['SampleLocation'] for r in csv.DictReader((ROOT/'sources/nz-sites.csv').open(encoding='utf-8-sig'))}
nz=[]
for s in allsite:
 if s['country']!='NZ':continue
 hist=nzhistory.get(s['site_id'].split(':',1)[1],[])
 r=hist[0] if hist else {}
 pairs=sorted({(h['lat'],h['lon']) for h in hist})
 o={**{k:s[k] for k in ('site_id','site_name','currently_mapped','latest_date')},**r,'location_precision':'source_published_site' if hist else 'unresolved','coordinate_method':'Latest valid matching row in official ESR sites.csv revision history','currently_in_source_metadata':s['site_id'].split(':',1)[1] in current,'historical_coordinate_variants':[{'lat':p[0],'lon':p[1]} for p in pairs],'historical_coordinate_conflict':len(pairs)>1,'raw_matches_published':not s['raw_coordinate_pairs'] or [r.get('lat'),r.get('lon')] in [list(p) for p in s['raw_coordinate_pairs']],'survey_accuracy_verified':False,'retrieved_date':DATE}
 nz.append(o);s['research_location']=o

def norm(x):
 x=unicodedata.normalize('NFKD',x).encode('ascii','ignore').decode().lower().replace('saint ','st ')
 x=re.sub(r'\bcity and borough\b','',x)
 x=re.sub(r'\b(county|parish|municipio|municipality|borough|census area|planning region)\b','',x)
 return re.sub('[^a-z0-9]','',x)
counties=[]
for year in (2025,2021):
 with zipfile.ZipFile(ROOT/f'sources/us-counties-{year}.zip') as z:
  content=z.read(z.namelist()[0]).decode('utf-8-sig')
 rows=csv.DictReader(io.StringIO(content),delimiter='|' if year==2025 else '\t')
 for r in rows:
  r={k.strip():v.strip() for k,v in r.items()}
  counties.append({'state':r['USPS'],'geoid':r['GEOID'],'name':r['NAME'],'lat':float(r['INTPTLAT']),'lon':float(r['INTPTLONG']),'reference_year':year,'source_url':f'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/{year}_Gazetteer/{year}_Gaz_counties_national.zip'})
idx=collections.defaultdict(list)
for c in counties:idx[c['state'],norm(c['name'])].append(c)

def match(state,name):
 rows=idx.get((state,norm(name)),[])
 if not rows:
  # Independent city alias only when it identifies a unique official entity.
  rows=[c for c in counties if c['state']==state and c['name'].lower().endswith(' city') and norm(c['name'][:-5])==norm(name)]
 if not rows:return None
 year=max(r['reference_year'] for r in rows);rows=[r for r in rows if r['reference_year']==year]
 return rows[0] if len(rows)==1 else None
us=[]
for s in allsite:
 if s['country']!='US':continue
 names=[n.strip() for n in (s['admin2'] or '').split(',') if n.strip()]
 # County/city distinction is preserved. No fuzzy or cross-state guessing.
 matched=[match(s['admin1'],n) for n in names]
 missing=[n for n,c in zip(names,matched) if c is None]
 valid=bool(names) and not missing and not s['latest_metadata_tie']
 cs=list({c['geoid']:c for c in matched if c}.values())
 precision=('county' if len(cs)==1 else 'multi_county') if valid else 'unresolved'
 # Multi-county mean is explicitly representative only; it is not a sewershed centroid.
 o={**{k:s[k] for k in ('site_id','site_name','admin1','admin2','currently_mapped')},'location_precision':precision,'lat':round(sum(c['lat'] for c in cs)/len(cs),6) if valid else None,'lon':round(sum(c['lon'] for c in cs)/len(cs),6) if valid else None,'coordinate_method':('Census county internal point' if len(cs)==1 else 'Unweighted mean of reported counties’ Census internal points; not sewershed geometry') if valid else None,'counties':cs,'unresolved_county_names':missing,'latest_metadata_tie':s['latest_metadata_tie'],'metadata_variant_count':s['metadata_variant_count'],'facility_location':False,'retrieved_date':DATE,'site_metadata_sources':sorted({u for r in s['metadata_variants'] for u in r['provenance_urls']})}
 if not valid:o['unresolved_reason']='Conflicting latest metadata' if s['latest_metadata_tie'] else ('Missing county metadata' if not names else 'Unmatched or ambiguous county/state name')
 us.append(o);s['research_location']=o
for s in allsite:
 if s['country']=='CA':s['research_location']={'location_precision':'see_canada_location_audit','note':'Separate Canadian source audit; raw dataset has no coordinates.'}
summary={'audit_date':DATE,'raw_unique_sites':len(allsite),'current_map_unique_sites':len({r['site_id'] for r in maprows}),'current_map_site_pathogen_rows':len(maprows),'by_country':{},'nz':{'resolved':sum(r['location_precision']!='unresolved' for r in nz),'currently_in_metadata':sum(r['currently_in_source_metadata'] for r in nz),'coordinate_conflicts':sum(r['historical_coordinate_conflict'] for r in nz),'excluded_invalid_revisions':excluded},'us':dict(collections.Counter(r['location_precision'] for r in us))}
for country in ('US','NZ','CA'):
 ss=[r for r in allsite if r['country']==country]
 summary['by_country'][country]={'raw_sites':len(ss),'mapped_sites':sum(r['currently_mapped'] for r in ss),'raw_coordinates':sum(bool(r['raw_coordinate_pairs']) for r in ss),'metadata_conflicts':sum(r['metadata_variant_count']>1 for r in ss),'latest_metadata_ties':sum(r['latest_metadata_tie'] for r in ss),'raw_by_pathogen':dict(collections.Counter(p for r in ss for p in r['pathogens'])),'mapped_by_pathogen':dict(collections.Counter(p for r in ss for p in r['mapped_pathogens']))}
save('all-site-inventory.json',{'summary':summary,'sites':allsite})
save('nz-locations.json',nz);save('us-county-locations.json',us);save('inventory-summary.json',summary)
save('inventory-source-hashes.json',{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((ROOT/'sources').iterdir()) if p.name.startswith(('nz-sites','us-counties'))})
print(json.dumps(summary,indent=2))
print('US unresolved:',[(r['site_id'],r['admin1'],r['admin2'],r.get('unresolved_reason')) for r in us if r['location_precision']=='unresolved'])
