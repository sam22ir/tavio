import { describe, expect, it } from 'vitest';
import { splitName } from '../service/team-sync';

describe('splitName', () => {
  it('reads a capitalised surname written first', () => {
    expect(splitName('DJEMAI Baha')).toEqual({ firstName: 'Baha', lastName: 'DJEMAI' });
    expect(splitName('OULD HAMOUDA Sid Ali')).toEqual({ firstName: 'Sid Ali', lastName: 'OULD HAMOUDA' });
  });
  it('reads first name first otherwise', () => {
    expect(splitName('Oussama Chouki')).toEqual({ firstName: 'Oussama', lastName: 'Chouki' });
    expect(splitName('Samir saadi')).toEqual({ firstName: 'Samir', lastName: 'saadi' });
  });
  it('handles one word and blanks', () => {
    expect(splitName('Karim')).toEqual({ firstName: 'Karim', lastName: '-' });
    expect(splitName('  ')).toEqual({ firstName: '-', lastName: '-' });
  });
});
