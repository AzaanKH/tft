import { describe, expect, it } from 'vitest';
import { flattenInfoUpdate, TftSessionRecorder } from './sessionRecorder';

describe('TftSessionRecorder', () => {
  it('normalizes JSON encoded info updates', () => {
    expect(flattenInfoUpdate({
      feature: 'match_info',
      category: 'match_info',
      key: 'round_type',
      data: '{"stage":"4-1","name":"PVP"}',
    }, 100)[0]).toMatchObject({ value: { stage: '4-1', name: 'PVP' } });
  });

  it('drops live opponent board data and never stores augments', () => {
    const recorder = new TftSessionRecorder(0);
    recorder.ingestInfo({
      feature: 'board',
      category: 'board',
      key: 'opponent_board_pieces',
      data: '{"cell_1":{"name":"TFT_Unit"}}',
    }, 10);
    recorder.ingestInfo({ feature: 'augments', category: 'me', key: 'picked_augment', data: 'forbidden' }, 11);

    expect(recorder.export().tail).toEqual([]);
  });

  it('segments planning and combat data by round', () => {
    const recorder = new TftSessionRecorder(0);
    recorder.ingestInfo({ feature: 'match_info', category: 'match_info', key: 'round_type', data: '{"stage":"3-2","name":"PVP"}' }, 10);
    recorder.ingestInfo({ feature: 'me', info: { me: { gold: '32' } } }, 20);
    recorder.ingestEvents({ name: 'battle_start', data: 'PVP' }, 30);
    recorder.ingestInfo({ feature: 'match_info', info: { match_info: { local_player_damage: '{"unit_1":{"damage":1200}}' } } }, 40);
    recorder.ingestEvents({ name: 'round_end' }, 50);

    const [round] = recorder.export().rounds;
    expect(round.stage).toBe('3-2');
    expect(round.planning.some((datum) => datum.key === 'gold')).toBe(true);
    expect(round.combat.some((datum) => datum.key === 'local_player_damage')).toBe(true);
    expect(round.endedAt).toBe(50);
  });
});
