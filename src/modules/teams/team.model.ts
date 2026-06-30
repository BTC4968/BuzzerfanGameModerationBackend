export interface TeamResponse {
  id: string;
  name: string;
  shortName: string;
  code: string;
  crestUrl: string | null;
  primaryColor: string;
  accentColor: string;
}

export interface PlayerResponse {
  id: string;
  teamId: string;
  squadNumber: number;
  displayName: string;
  position: string;
}

export interface TeamWithPlayers extends TeamResponse {
  players: PlayerResponse[];
}

export interface LineupsResponse {
  home: TeamWithPlayers;
  away: TeamWithPlayers;
}
