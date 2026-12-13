// llms.txt — a plain-text reading of this page, generated from the same content
// collections the site renders from. It exists so an agent reading this site gets
// the facts without parsing markup, and it cannot drift from the page because both
// are built from the same YAML.
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { epochLabel } from '../lib/epoch';

const statusWord: Record<string, string> = {
  live: 'live',
  dev: 'in development',
  experimental: 'experimental',
  planned: 'planned',
};

export const GET: APIRoute = async () => {
  const profile = (await getCollection('profile'))[0].data;
  const records = (await getCollection('records')).sort((a, b) => a.data.order - b.data.order);
  const relations = (await getCollection('relations')).sort((a, b) => a.data.order - b.data.order);
  const skills = (await getCollection('skills')).sort((a, b) => a.data.order - b.data.order);
  const limits = (await getCollection('limits'))[0].data;
  const journey = (await getCollection('journey')).sort((a, b) =>
    a.data.startDate.localeCompare(b.data.startDate)
  );

  const id = profile.identity;

  const body = `# ${id.name} — CRONOUS

> ${id.system} is the personal record of ${id.name}, a software developer in ${id.location}.
> ${id.tagline}. Everything stated here is either measured or declared unrecorded; nothing is guessed.

## Identity

- Name: ${id.name}
- Handle: ${id.alias}
- Base: ${id.location} (${id.timezone}, UTC${id.utcOffset})
- Email: ${id.email}
- GitHub: ${id.github}
- Study: ${profile.education.programme}, ${profile.education.degree}, ${profile.education.institution}
- Availability: ${id.availabilityNote}
- Roles: ${profile.roles.join(' · ')}

## Records

${records
  .map(
    (r) => `### ${r.data.numeral} — ${r.data.name}

- Category: ${r.data.category}
- Status: ${statusWord[r.data.status]} — ${r.data.statusNote}
- Epoch: ${epochLabel(r.data.epoch)}
- Role: ${r.data.role}
- Stack: ${r.data.stack.join(', ')}
- Thesis: ${r.data.thesis}
- The hard part: ${r.data.challenge}${r.data.linkNote ? `\n- Note: ${r.data.linkNote}` : ''}`
  )
  .join('\n\n')}

## Relations

Every row below is a statement about the live host, except where marked planned.

${relations
  .map(
    (r) =>
      `- ${r.data.from} ${r.data.relation} ${r.data.to}${
        r.data.precision === 'planned' ? ' (planned)' : ''
      } — ${r.data.evidence}`
  )
  .join('\n')}

## Journey

${journey
  .map(
    (j) =>
      `- ${j.data.startDate.slice(0, 4)}${j.data.precision === 'inferred' ? ' (inferred)' : ''} — ${
        j.data.title
      } (${j.data.kind})${
        j.data.endDate === 'ongoing' ? ', running' : `, closed ${j.data.endDate.slice(0, 4)}`
      }: ${j.data.body}`
  )
  .join('\n')}

## Arsenal

${skills
  .map(
    (g) =>
      `### ${g.data.group}\n\n${g.data.note}\n\n${g.data.items
        .map((i) => `- ${i.name} (${i.depth}) — ${i.evidence}`)
        .join('\n')}`
  )
  .join('\n\n')}

## Stated limitations

${limits.items.map((l, i) => `${i + 1}. ${l}`).join('\n')}

## Reading conventions used on this page

- An epoch written \`2026.12\` means year 2026, ISO week 12. A bare \`2026\` means the year
  only; no month or day precision is claimed.
- A trailing \`≈\` marks a date that is inferred rather than recorded.
- \`Unrecorded\` is a real value. It means the fact was not established, and it is shown
  rather than filled with a plausible guess.
- A star on the chart is positioned by its epoch, not by hand.
`;

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
