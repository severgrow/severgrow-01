// WHO IS WHO ON THE PLANET, for the chat (online/territory-chat.ts). A chat message carries a name and
// a #tag, never a player id; the public map carries the same tag beside each tile's owner. Matching the
// two gives a message its writer's land colour, and the way to that land and that profile. A writer
// with no land has no entry: the page knows nothing more about them. Pure.
type Claim = { ownerId: string; ownerName: string | null; ownerTag: string; ownerLevel?: number | null; colour: string };
export type Person = { ownerId: string; name: string | null; level: number | null; colour: string };

/** Everybody with land, by #tag. A tag is short, so two players may share one: both are kept. */
export type People = ReadonlyMap<string, readonly Person[]>;

export const peopleOf = (claims: readonly Claim[]): People => {
  const people = new Map<string, Person[]>();
  const seen = new Set<string>();
  for (const claim of claims) {
    if (seen.has(claim.ownerId)) continue;
    seen.add(claim.ownerId);
    const person = { ownerId: claim.ownerId, name: claim.ownerName, level: claim.ownerLevel ?? null, colour: claim.colour };
    const same = people.get(claim.ownerTag);
    if (same) same.push(person); else people.set(claim.ownerTag, [person]);
  }
  return people;
};

/** The one player the tag and the name both allow (the map may not know a name). Two who cannot be told
 *  apart are nobody: never the wrong person's land or profile. */
export const personOf = (people: People, message: { name: string; tag: string }): Person | null => {
  const could = (people.get(message.tag) ?? []).filter((person) => person.name === null || person.name === message.name);
  return could.length === 1 ? could[0]! : null;
};
