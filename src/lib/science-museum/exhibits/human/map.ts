import type {
  EvolutionMapNodeDefinition,
  RelatedBranchDefinition,
} from '@/lib/science-museum/types';

export const HUMAN_MAP_NODES: readonly EvolutionMapNodeDefinition[] = [
  { stageId: 'stage-01-pikaia', yearsAgo: 508_000_000, lane: 'main' },
  { stageId: 'stage-02-tiktaalik', yearsAgo: 375_000_000, lane: 'main' },
  { stageId: 'stage-03-purgatorius', yearsAgo: 66_000_000, lane: 'main' },
  { stageId: 'stage-04-lucy', yearsAgo: 3_200_000, lane: 'main' },
  { stageId: 'stage-05-habilis', yearsAgo: 2_100_000, lane: 'main' },
  { stageId: 'stage-06-erectus', yearsAgo: 1_500_000, lane: 'main' },
  { stageId: 'stage-07-neanderthal', yearsAgo: 100_000, lane: 'branch' },
  { stageId: 'stage-08-sapiens-early', yearsAgo: 40_000, lane: 'main' },
  { stageId: 'stage-09-agriculture', yearsAgo: 10_000, lane: 'main' },
  { stageId: 'stage-10-industrial', yearsAgo: 250, lane: 'main' },
  { stageId: 'stage-11-digital', yearsAgo: 10, lane: 'main' },
];

export const HUMAN_RELATED_BRANCHES: readonly RelatedBranchDefinition[] = [
  {
    id: 'paranthropus',
    yearsAgoStart: 2_300_000,
    yearsAgoEnd: 1_200_000,
    branchesFromStageId: 'stage-04-lucy',
  },
  {
    id: 'heidelbergensis',
    yearsAgoStart: 700_000,
    yearsAgoEnd: 200_000,
    branchesFromStageId: 'stage-06-erectus',
  },
  {
    id: 'naledi',
    yearsAgoStart: 335_000,
    yearsAgoEnd: 236_000,
    branchesFromStageId: 'stage-06-erectus',
  },
  {
    id: 'denisovan',
    yearsAgoStart: 400_000,
    yearsAgoEnd: 50_000,
    branchesFromStageId: 'stage-07-neanderthal',
  },
  {
    id: 'floresiensis',
    yearsAgoStart: 100_000,
    yearsAgoEnd: 50_000,
    branchesFromStageId: 'stage-06-erectus',
  },
];
