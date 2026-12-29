// Made by scripts/build-site.mjs out of teams/: only what the page shows, never the instructions.
declare module 'virtual:teams' {
  export interface SiteBot {
    name: string;
    role: string;
    color: string;
    shape: 'blob' | 'hex' | 'squircle';
    boss: boolean;
  }
  export interface SiteTeam {
    id: string;
    icon: string;
    name: string;
    description: string;
    bots: SiteBot[];
  }
  const teams: Record<'en' | 'es' | 'pt', SiteTeam[]>;
  export default teams;
}
