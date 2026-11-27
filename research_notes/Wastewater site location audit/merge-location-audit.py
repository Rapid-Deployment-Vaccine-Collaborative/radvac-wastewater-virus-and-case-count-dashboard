"""Merge completed audit artifacts, preserving evidence and unresolved records. No network or app writes."""
import collections
import hashlib
import json
import math
from pathlib import Path

NOTES = Path(__file__).resolve().parent
REPO = NOTES.parent.parent
INPUTS = ['all-site-inventory.json', 'nz-locations.json', 'us-county-locations.json', 'canada-locations.json', 'us-verified-locations.json']
data = {name: json.loads((NOTES / name).read_text()) for name in INPUTS}
inventory = data['all-site-inventory.json']['sites']
country_records = {
    'NZ': data['nz-locations.json'],
    'US': data['us-county-locations.json'],
    'CA': data['canada-locations.json']['sites'],
}
indexes = {country: {row['site_id']: row for row in rows} for country, rows in country_records.items()}
for country, rows in country_records.items():
    assert len(indexes[country]) == len(rows), f'Duplicate {country} research IDs'
    assert set(indexes[country]) == {s['site_id'] for s in inventory if s['country'] == country}
assert data['us-verified-locations.json']['matches'] == [], 'Review new precise US matches before merging'

def urls_from(value):
    result = set()
    if isinstance(value, dict):
        for key, item in value.items():
            if key in ('source_url', 'source_urls', 'evidence_urls', 'provenance_urls', 'site_metadata_sources'):
                result.update([item] if isinstance(item, str) else item)
            elif isinstance(item, (dict, list)):
                result.update(urls_from(item))
    elif isinstance(value, list):
        for item in value:
            result.update(urls_from(item))
    return result

sites = []
for original in sorted(inventory, key=lambda row: row['site_id']):
    evidence = indexes[original['country']][original['site_id']]
    country = original['country']
    usable = evidence.get('lat') is not None and evidence.get('lon') is not None
    flags = []
    notes = []
    if original['metadata_variant_count'] > 1:
        flags.append('historical_metadata_variants')
        notes.append('Historical metadata variants are retained; latest observation metadata determines the representative county assignment.')
    if original['latest_metadata_tie']:
        flags.append('latest_metadata_tie')
    if country == 'NZ':
        kind = 'source_published_site'
        precision = 'source_published_site_accuracy_unverified'
        status = 'source_published_point' if usable else 'unresolved'
        notes.append('Official ESR site-ID match from the latest valid archived metadata row; exact sampling-point and survey accuracy are not independently verified.')
        if not evidence['currently_in_source_metadata']:
            flags.append('historical_metadata_only')
        if evidence['historical_coordinate_conflict']:
            flags.append('historical_coordinate_variants')
            notes.append('Retained coordinate histories differ by 0.000001–0.000002 degrees longitude; this audit found no substantive relocation evidence in these differences.')
    elif country == 'CA':
        kind = evidence['location_kind'] or 'unresolved'
        precision = evidence['coordinate_precision']
        status = evidence['status']
        notes.extend(evidence[key] for key in ('precision_note', 'source_coordinate_note') if evidence.get(key))
        if evidence.get('quality_flag'):
            flags.append(evidence['quality_flag'])
        if evidence.get('unmatched_reason'):
            notes.append(evidence['unmatched_reason'])
        if evidence.get('infrastructure_candidates'):
            notes.append('Infrastructure candidate coordinates remain separate: final discharge points and unverified PHAC identity links are not accepted sampling locations.')
    else:
        precision = evidence['location_precision']
        kind = {'county': 'county_internal_point', 'multi_county': 'multi_county_internal_point_mean', 'unresolved': 'unresolved'}[precision]
        status = 'county_approximation' if usable else 'unresolved'
        notes.append('County/service-area representative only; no authoritative anonymous CDC ID to named facility crosswalk was verified in the investigated sources.')
        notes.append(evidence.get('coordinate_method') or evidence.get('unresolved_reason', 'No accepted coordinates.'))
        if evidence['unresolved_county_names']:
            flags.append('unresolved_county_names')
    if not original['currently_mapped']:
        flags.append('omitted_from_existing_map')
    row = {
        'site_id': original['site_id'], 'site_name': original['site_name'],
        'country': country, 'admin1': original['admin1'], 'admin2': original['admin2'],
        'lat': evidence.get('lat') if usable else None,
        'lon': evidence.get('lon') if usable else None,
        'usable_for_labeled_representation': usable,
        'precise_sampling_location_verified': False,
        'location_kind': kind, 'precision': precision, 'status': status,
        'source_urls': sorted(urls_from(evidence) | urls_from(original['metadata_variants'])),
        'notes': notes, 'flags': flags, 'mapped_before': original['currently_mapped'],
        'first_observation_date': original['first_date'], 'latest_observation_date': original['latest_date'],
        'pathogens': original['pathogens'], 'mapped_pathogens_before': original['mapped_pathogens'],
        'metadata_variant_count': original['metadata_variant_count'],
        'latest_metadata_tie': original['latest_metadata_tie'],
        'raw_coordinate_pairs': original['raw_coordinate_pairs'],
        'raw_metadata_variants': original['metadata_variants'],
        'location_evidence': evidence,
    }
    if 'map_omission_reason' in original:
        row['map_omission_reason'] = original['map_omission_reason']
    assert row['source_urls']
    if usable:
        assert math.isfinite(row['lat']) and -90 <= row['lat'] <= 90
        assert math.isfinite(row['lon']) and -180 <= row['lon'] <= 180
    sites.append(row)

counts = collections.Counter(s['country'] for s in sites)
assert len(sites) == len({s['site_id'] for s in sites}) == 2038
assert counts == {'US': 1828, 'NZ': 135, 'CA': 75}
assert sum(s['mapped_before'] for s in sites) == 1907
assert sum(s['usable_for_labeled_representation'] for s in sites) == 2008
assert sum(s['status'] == 'source_error_review' for s in sites) == 3
assert sum(s['status'] == 'unresolved' for s in sites) == 27
summary = {
    'audit_date': '2026-10-04', 'raw_unique_sites': len(sites),
    'mapped_before': sum(s['mapped_before'] for s in sites),
    'usable_for_labeled_representation': 2008, 'held_or_unresolved': 30,
    'independently_verified_precise_sampling_locations': 0,
    'by_country': {
        c: {'raw_sites': counts[c],
            'mapped_before': sum(s['country'] == c and s['mapped_before'] for s in sites),
            'usable_for_labeled_representation': sum(s['country'] == c and s['usable_for_labeled_representation'] for s in sites),
            'statuses': dict(sorted(collections.Counter(s['status'] for s in sites if s['country'] == c).items())),
            'location_kinds': dict(sorted(collections.Counter(s['location_kind'] for s in sites if s['country'] == c).items()))}
        for c in sorted(counts)
    },
}
result = {
    'schema_version': 1, 'summary': summary,
    'interpretation': 'Research only. Source-published points, official representative points and derived county points have different precision. No current dashboard coordinates were changed or synthetic offsets reused.',
    'coordinate_convention': 'Top-level lat/lon are decimal geographic degrees; null means no accepted point. Nested source records retain errors and non-geographic geometry exactly as audited.',
    'input_sha256': {name: hashlib.sha256((NOTES / name).read_bytes()).hexdigest() for name in INPUTS},
    'sites': sites,
}
(REPO / 'reports').mkdir(exist_ok=True)
out = REPO / 'reports/wastewater-site-location-audit.json'
out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(summary, indent=2))
print(f'Saved {out}')
