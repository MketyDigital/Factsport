export type PublicMediaCompetition = {
  name: string;
  region: string;
  description: string;
  icon: string;
  knockoutBracket: boolean;
  standingsCode?: string;
};

/**
 * Public route catalog for every competition accepted by the ESPN fixture
 * reconciliation source. A catalog entry enables a route; it does not imply
 * that current-season fixtures, a table, or live coverage are already present.
 */
export const PUBLIC_MEDIA_COMPETITIONS: PublicMediaCompetition[] = [
  { name: 'Premier League', region: 'England', description: 'English top-flight football', icon: '🏴', knockoutBracket: false, standingsCode: 'PL' },
  { name: 'Primeira Liga', region: 'Portugal', description: 'Portuguese top-flight football', icon: '🇵🇹', knockoutBracket: false, standingsCode: 'PPL' },
  { name: 'Eredivisie', region: 'Netherlands', description: 'Dutch top-flight football', icon: '🇳🇱', knockoutBracket: false, standingsCode: 'DED' },
  { name: 'Championship', region: 'England', description: 'English second-tier league', icon: '🏴', knockoutBracket: false, standingsCode: 'ELC' },
  { name: 'La Liga', region: 'Spain', description: 'Spanish top-flight football', icon: '🇪🇸', knockoutBracket: false, standingsCode: 'PD' },
  { name: 'Bundesliga', region: 'Germany', description: 'German top-flight football', icon: '🇩🇪', knockoutBracket: false, standingsCode: 'BL1' },
  { name: 'Serie A', region: 'Italy', description: 'Italian top-flight football', icon: '🇮🇹', knockoutBracket: false, standingsCode: 'SA' },
  { name: 'Ligue 1', region: 'France', description: 'French top-flight football', icon: '🇫🇷', knockoutBracket: false, standingsCode: 'FL1' },
  { name: 'Campeonato Brasileiro Série A', region: 'Brazil', description: 'Brazilian top-flight football', icon: '🇧🇷', knockoutBracket: false, standingsCode: 'BSA' },
  { name: 'Champions League', region: 'Europe', description: 'European club competition with league and knockout phases', icon: '⭐', knockoutBracket: true, standingsCode: 'CL' },
  { name: 'World Cup', region: 'International', description: 'International football’s global tournament', icon: '🌍', knockoutBracket: true },
  { name: 'Euros', region: 'Europe', description: 'European national-team championship', icon: '🇪🇺', knockoutBracket: true },
  { name: 'Copa America', region: 'South America', description: 'South American national-team championship', icon: '🌎', knockoutBracket: true },
  { name: 'AFCON', region: 'Africa', description: 'Africa Cup of Nations', icon: '🦁', knockoutBracket: true },
  { name: 'Europa League', region: 'Europe', description: 'European club competition with league and knockout phases', icon: '🏆', knockoutBracket: true },
  { name: 'Europa Conference League', region: 'Europe', description: 'European club competition with league and knockout phases', icon: '🏆', knockoutBracket: true },
  { name: 'FA Cup', region: 'England', description: 'English domestic cup competition', icon: '🏆', knockoutBracket: true },
  { name: 'Carabao Cup', region: 'England', description: 'English league cup competition', icon: '🏆', knockoutBracket: true },
  { name: 'Copa del Rey', region: 'Spain', description: 'Spanish domestic cup competition', icon: '🏆', knockoutBracket: true },
  { name: 'Coppa Italia', region: 'Italy', description: 'Italian domestic cup competition', icon: '🏆', knockoutBracket: true },
  { name: 'Coupe de France', region: 'France', description: 'French domestic cup competition', icon: '🏆', knockoutBracket: true },
  { name: 'DFB-Pokal', region: 'Germany', description: 'German domestic cup competition', icon: '🏆', knockoutBracket: true },
  { name: 'International Friendlies', region: 'International', description: 'International friendly fixtures', icon: '🌍', knockoutBracket: false },
  { name: 'UEFA Nations League', region: 'Europe', description: 'European national-team league and finals competition', icon: '🇪🇺', knockoutBracket: true },
  { name: 'CONCACAF Nations League', region: 'North and Central America', description: 'CONCACAF national-team league and finals competition', icon: '🌎', knockoutBracket: true },
  { name: 'World Cup Qualifiers (CONMEBOL)', region: 'South America', description: 'CONMEBOL qualifying fixtures for the FIFA World Cup', icon: '🌎', knockoutBracket: false },
  { name: 'World Cup Qualifiers (UEFA)', region: 'Europe', description: 'UEFA qualifying fixtures for the FIFA World Cup', icon: '🇪🇺', knockoutBracket: false },
  { name: 'World Cup Qualifiers (AFC)', region: 'Asia', description: 'AFC qualifying fixtures for the FIFA World Cup', icon: '🌏', knockoutBracket: false },
  { name: 'World Cup Qualifiers (CONCACAF)', region: 'North and Central America', description: 'CONCACAF qualifying fixtures for the FIFA World Cup', icon: '🌎', knockoutBracket: false },
  { name: 'AFCON Qualifiers', region: 'Africa', description: 'Qualifying fixtures for the Africa Cup of Nations', icon: '🌍', knockoutBracket: false },
];

export const PUBLIC_MEDIA_COMPETITION_NAMES = new Set(
  PUBLIC_MEDIA_COMPETITIONS.map(competition => competition.name),
);

export const PUBLIC_MEDIA_STANDINGS_NAMES = new Set(
  PUBLIC_MEDIA_COMPETITIONS.filter(competition => competition.standingsCode).map(competition => competition.name),
);

export const PUBLIC_MEDIA_STANDINGS_CODES = new Set(
  PUBLIC_MEDIA_COMPETITIONS.flatMap(competition => competition.standingsCode ? [competition.standingsCode] : []),
);

export function getPublicMediaCompetition(name: string) {
  return PUBLIC_MEDIA_COMPETITIONS.find(competition => competition.name === name) || null;
}

export function hasPublicMediaKnockoutBracket(name: string) {
  return getPublicMediaCompetition(name)?.knockoutBracket === true;
}
