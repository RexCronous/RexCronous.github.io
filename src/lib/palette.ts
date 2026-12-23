import { getCollection } from 'astro:content';

const SECTIONS = [
  { label: 'Catalogue', hash: '#catalogue' },
  { label: 'Journey',   hash: '#journey'   },
  { label: 'Arsenal',   hash: '#arsenal'   },
  { label: 'Limits',    hash: '#limits'    },
  { label: 'Contact',   hash: '#contact'   },
];

const STATUS_LABEL = {
  live: 'live',
  dev: 'in development',
  experimental: 'experimental',
  planned: 'planned',
};

export async function paletteData({ home = false } = {}) {
  const out = SECTIONS.map((s) => ({
    kind: 'section',
    group: 'This page',
    label: s.label,
    meta: '',
    href: home ? s.hash : `/${s.hash}`,
  }));

  out.push({ kind: 'page', group: 'This site', label: 'About', meta: 'profile', href: '/about/' });

  const records = await getCollection('records');
  records
    .sort((a, b) => a.data.order - b.data.order)
    .forEach((r) => {
      out.push({
        kind: 'record',
        group: 'Work',
        label: r.data.name,
        meta: r.data.category || STATUS_LABEL[r.data.status] || '',
        href: `/projects/${r.id.replace(/^\d+-/, '')}/`,
      });
    });
  const services = await getCollection('services');
  services
    .filter((s) => s.data.host)
    .sort((a, b) => a.data.order - b.data.order)
    .forEach((s) => {
      const host = s.data.host;
      if (!host) return;
      out.push({
        kind: 'service',
        group: 'Services',
        label: s.data.name,
        meta: host,
        href: `https://${host}`,
      });
    });

  return out;
}
