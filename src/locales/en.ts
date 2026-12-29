import type { Dict } from '../../shared/i18n';
import shell from './en/shell';
import bots from './en/bots';
import settings from './en/settings';
import work from './en/work';
import connections from './en/connections';
import modes from './en/modes';
import tour from './en/tour';
import extras from './en/extras';
import routines from './en/routines';
import phone from './en/phone';
import teams from './en/teams';
import game from './en/game';

const all: Dict = { ...shell, ...bots, ...settings, ...work, ...connections, ...modes, ...tour, ...extras, ...routines, ...phone, ...teams, ...game, };

export default all;
