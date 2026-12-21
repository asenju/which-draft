import data from './examples.json';
import extra from './briefs.json';
import { sampleBriefs } from './eval.js';

export const samples = sampleBriefs(data, extra);
