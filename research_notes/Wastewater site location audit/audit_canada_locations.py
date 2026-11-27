"""Reproduce the Canadian location audit from saved public-source snapshots.
Run from repository root. No network requests and no ingestion/dashboard mutations.
"""
import json, pathlib, re, unicodedata, hashlib
from collections import Counter
P=pathlib.Path('research_notes/Wastewater site location audit')
PHAC='https://health-infobase.canada.ca/src/json/wastewater/'
ECCC='https://maps-cartes.ec.gc.ca/arcgis/rest/services/DMS/Treatment_types/MapServer/1'
SJ='https://saintjohn.ca/sites/default/files/documents/681001T.bid%20polymer_0.pdf'
HALIFAX='https://www.halifaxwater.ca/notice/fairview-and-halifax-area-wastewater-system-maintenance-1'
OLEARY='https://www.princeedwardisland.ca/en/building/access-pei-oleary?wbdisable=true'
sites={x['site_id']:x for x in json.load(open('public/aggregates/sites.json')) if x['country']=='CA'}
sources={f:{g['properties']['Location']:g for g in json.load(open(P/('phac-'+f)))['objects']['siteFeatures']['geometries']} for f in ['siteLoc1.json','siteLoc.json']}
def norm(s):return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower()).strip()
aliases={'Melville':('Melvile','source spelling correction; unique Saskatchewan place-name match'), 'Île-à-la-Crosse':('�le-�-la-Crosse','source replacement-character encoding repair; unique Saskatchewan place-name match'), 'Saint John - Eastern Site':('Saint John','source address 441 Red Head Road independently identifies Eastern Wastewater Treatment Facility in City of Saint John tender')}
flags={'Whitehorse - Marwell':('invalid_longitude_sign','Source longitude +135.0523 is outside Canada; retained as source evidence, no silent sign correction.'), 'Halifax Halifax':('facility_name_conflict','PHAC Site Name is Herring COVE WWTP; Halifax Water identifies Halifax WWTF separately at 2180 Barrington Street. Sampling identity requires confirmation.'), 'Alberton':('wrong_community_office','PHAC identifies Access PEI O\'Leary, 45 East Drive; provincial government confirms this is an office in O\'Leary, not an Alberton wastewater facility.')}
features=json.load(open(P/'eccc-treatment-types.json'))['features']
manual_terms={'Edmonton Goldbar':['gold bar'], 'Kingston Cataraqui Bay':['cataraqui bay'], 'London Greenway North':['greenway'], 'London Greenway South':['greenway'], 'Peel G.E. Booth':['g e booth'], 'Dominion-Bridgeport':['dominion bridgeport'], 'Halifax Millcove':['mill cove water pollution'], 'Central Colchester':['central colchester'], 'Saint John - Eastern Site':['eastern wastewater'], 'Saint John - Lancaster Site':['lancaster'], "St. John's":['riverhead'], 'City of Charlottetown and Town of Stratford':['charlottetown'], 'Île-à-la-Crosse':['ile a la crosse']}
rows=[]
for sid,s in sorted(sites.items()):
 name=s['site_name']; key=name;match=None;file=None;method='exact_location_key'
 for f,lookup in sources.items():
  if key in lookup:match=lookup[key];file=f;break
 if match is None and name in aliases:
  key,method=aliases[name]
  for f,lookup in sources.items():
   if key in lookup:match=lookup[key];file=f;break
 row={'site_id':sid,'site_name':name,'country':'CA','admin1':s['admin1'],'audit_date':'2026-10-04','status':'unresolved','lat':None,'lon':None,'location_kind':None,'coordinate_precision':'not_resolved','identity_match_confidence':None,'match_method':None,'evidence_urls':[],'unmatched_reason':None,'source_records':[],'infrastructure_candidates':[]}
 if match:
  a=match['properties'];lat=a.get('Site Latitude',a.get('Site Latitud'));lon=a.get('Site Longitude')
  row.update(status='official_point',lat=lat,lon=lon,location_kind='official_map_representative',coordinate_precision='not_independently_established',identity_match_confidence='high' if method=='exact_location_key' else 'moderate',match_method=method,evidence_urls=[PHAC+file])
  row['source_records'].append({'source_url':PHAC+file,'source_location_key':key,'properties':a,'geometry_coordinates':match['coordinates']})
  row['source_coordinate_note']='Use the Site Latitude/Site Longitude properties; siteLoc1 geometry coordinates are projected map positions, not longitude/latitude.'
  source_name=norm(a.get('Site Name')); source_addr=norm(a.get('Site Address'))
  row['facility_context_in_source']=any(t in source_name for t in ['wastewater','treatment','pollution','wwtp','sewage'])
  row['precision_note']='Published by PHAC for this monitoring-site key. Numeric decimal precision is not evidence of sampling-point accuracy.'
  if a.get('Source')=='SHA':row['precision_note']='PHAC SHA-sourced representative point without facility name/address; many values are coarse community coordinates. Treat as approximate community location.'
  if name in ['London Greenway North','London Greenway South']:row['precision_note']='North and South share identical published latitude/longitude. Preserve both monitoring IDs at the same point; any display offset must be marked as a display offset.'
  if name=='Saint John - Eastern Site':row['evidence_urls'].append(SJ)
  if name in flags:
   code,reason=flags[name];row.update(status='source_error_review',lat=None,lon=None,location_kind=None,coordinate_precision='not_resolved',unmatched_reason=reason,quality_flag=code)
   if name=='Halifax Halifax':row['evidence_urls'].append(HALIFAX)
   if name=='Alberton':row['evidence_urls'].append(OLEARY)
 else:
  row['unmatched_reason']='No exact or accepted normalized/independently corroborated alias in either public PHAC site-location file.'
  row['evidence_urls']=[PHAC+'siteLoc1.json',PHAC+'siteLoc.json']
  if name=='Central Colchester':
   a=sources['siteLoc.json']['Colchester County'];row['source_records'].append({'source_url':PHAC+'siteLoc.json','source_location_key':'Colchester County','properties':a['properties'],'status':'candidate_alias_not_accepted','reason':'Geographic/facility-name candidate; no verified PHAC rename mapping.'})
 # Retain municipal/facility-name infrastructure candidates separately. Never substitute outfall coordinates.
 terms=manual_terms.get(name)
 if terms is None:
  term=re.sub(r'^(Vancouver|Calgary|Winnipeg|Toronto|Halifax) ','',name)
  terms=[norm(term)]
 for feat in features:
  a=feat['attributes']
  if a['Province_EN']!=s['admin1']:continue
  system=norm(a['System']);city=norm(a['City'])
  matched=any((' '+norm(t)+' ') in (' '+system+' ') or norm(t)==city for t in terms)
  if not matched:continue
  row['infrastructure_candidates'].append({'facility_id':a['Facility_id'],'system_name':a['System'],'city':a['City'],'lat':a['Latitude'],'lon':a['Longitude'],'location_kind':'final_discharge','point_type':a['Point_Type'],'verification_status':a['Verification_Status'],'identity_match_method':'facility-name or municipality-name candidate; no PHAC sampling-ID crosswalk','source_url':ECCC+'/query?where=Facility_id%3D'+str(a['Facility_id'])+'&outFields=*&returnGeometry=true&outSR=4326&f=json','may_be_used_as_sampling_point':False})
 if name=='Victoria':row['unmatched_reason']+=' Victoria city-name matches include unrelated systems; none establishes the monitoring site identity.'
 rows.append(row)
counts=Counter(r['status'] for r in rows)
summary={'audit_date':'2026-10-04','scope':'All unique Canadian sites in public/aggregates/sites.json across all pathogens','sites':len(rows),'exact_matches_combined':sum(r['match_method']=='exact_location_key' for r in rows),'accepted_aliases':sum(r['match_method'] not in [None,'exact_location_key'] for r in rows),'statuses':dict(counts),'usable_official_representative_points':counts['official_point'],'verified_precise_sampling_points':0,'with_infrastructure_candidates':sum(bool(r['infrastructure_candidates']) for r in rows),'unresolved_with_infrastructure_candidates':sum(r['status']!='official_point' and bool(r['infrastructure_candidates']) for r in rows),'source_map_record_counts':{f:len(v) for f,v in sources.items()},'eccc_records_fetched':len(features),'notes':['Official representative-point location and identity-match confidence are distinct from facility/sampling-coordinate precision.','Source errors retain original numeric values in source_records only.','No geocoder was used; no province-centroid or invented offsets are counted as resolved.']}
(P/'canada-locations.json').write_text(json.dumps({'summary':summary,'sites':rows},ensure_ascii=False,indent=2)+'\n')
(P/'canada-source-manifest.json').write_text(json.dumps({'retrieved_as_of':'2026-10-04','sources':[{'file':f,'sha256':hashlib.sha256((P/f).read_bytes()).hexdigest(),'url':u} for f,u in [('phac-siteLoc1.json',PHAC+'siteLoc1.json'),('phac-siteLoc.json',PHAC+'siteLoc.json'),('phac-wastewater-map.js','https://health-infobase.canada.ca/src/js/wastewater/v3/wastewater.js'),('eccc-treatment-types.json',ECCC+'/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=json')]]},indent=2)+'\n')
print(json.dumps(summary,indent=2))
for r in rows:
 if r['status']!='official_point':print(r['site_name'],r['status'],'candidates',[(a['facility_id'],a['system_name']) for a in r['infrastructure_candidates']])
