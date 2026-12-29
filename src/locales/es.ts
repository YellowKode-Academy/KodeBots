import type { Dict } from '../../shared/i18n';
import shell from './es/shell';
import bots from './es/bots';
import settings from './es/settings';
import work from './es/work';
import connections from './es/connections';
import modes from './es/modes';
import tour from './es/tour';
import extras from './es/extras';
import routines from './es/routines';
import phone from './es/phone';
import teams from './es/teams';
import game from './es/game';

const all: Dict = { ...shell, ...bots, ...settings, ...work, ...connections, ...modes, ...tour, ...extras, ...routines, ...phone, ...teams, ...game, };

export default all;
