import { describe, expect, it } from 'vitest';
import jobs from '../src/data/jobs';
import points from '../src/data/vkusvill-points.json';
import { groups, pointHref, byCity, alternatives } from '../src/utils/vkusvillLocations';
import { buildJobsByCityMap, getCityJobsFromMap, filterJobsByCriteria } from '../src/utils/jobFilters';
import { distributeAcrossCities } from '../src/utils/distributeJobs';
import { getLeadFormEligibility } from '../src/utils/leadFormEligibility';

describe('ВкусВилл • адреса и выдача', () => {
  it('pins exactly the two relevant modes before batching', () => {
    const map = buildJobsByCityMap(jobs);
    for (const [city] of byCity) {
      const bucket = getCityJobsFromMap(map,city);
      const filtered = filterJobsByCriteria(jobs,{city});
      expect(filtered.slice(0,2).map(j=>j.slug)).toEqual(bucket.slice(0,2).map(j=>j.slug));
      for (const pair of [bucket.slice(0,2),filtered.slice(0,2)]) {
        expect(pair.map(j=>j.transport).sort()).toEqual(['auto','bicycle']);
        expect(pair.every(j=>j.company==='ВкусВилл' && j.location===city && getLeadFormEligibility(j).eligible)).toBe(true);
      }
    }
    const home = distributeAcrossCities(jobs,24);
    expect(home.length).toBe(24);
    expect(home.slice(0,2).map(j=>j.company)).toEqual(['ВкусВилл','ВкусВилл']);
    expect(home.slice(2).some(j=>j.company==='ВкусВилл')).toBe(false);
  });
  it('has a unique route per point and groups genuinely different address sets', () => {
    const urls = [...points.map(pointHref),...groups.map(g=>g.href)];
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.every(path=>/^\/vkusvill\/[a-z0-9-]+\/[a-z0-9-]+\/$/.test(path))).toBe(true);
    expect(new Set(groups.map(g=>g.points.map(p=>p.id).sort().join(','))).size).toBe(groups.length);
    for(const g of groups) expect(g.points.length).toBeGreaterThan(1);
    for(const p of points) {
      if(p.metro) expect(p.metro.meters).toBeLessThanOrEqual(2000);
      expect(alternatives(p).every(x=>x.point.city===p.city && x.point.id!==p.id)).toBe(true);
    }
  });
});
