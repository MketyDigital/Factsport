export type PlayerMatchPerformance = {playerId:string;teamId:string;name:string;number:string|null;position:string|null;starter:boolean|null;stats:Record<string,number>};
export type PlayerMatchPerformances = {source:'espn-completed-match';eventId:string;home:PlayerMatchPerformance[];away:PlayerMatchPerformance[]};
export const PLAYER_MATCH_FIELDS: readonly {key:string;label:string;short:string}[];
export function normalizePlayerMatchPerformances(raw:unknown,fixture:{espn_id:string;home_team:string;away_team:string;match_date:string}):PlayerMatchPerformances|null;
