/* Définition des modules réels du rack.
 * Les contrôles et jacks reprennent les façades Behringer (guides de démarrage rapide) :
 * - BRAINS : oscillateur multi-moteurs (16 HP)
 * - ABACUS : analogue music computer (20 HP)
 * - SKIES : processeur granulaire (18 HP)
 * - SURGES : filtre multimode (8 HP)
 * - 140 : double enveloppe ADSR / LFO (16 HP)
 *
 * Types de contrôles :
 * - "knob"      : potentiomètre continu (0-100)
 * - "toggle"    : état on/off (ex. CYCLE, FREEZE)
 * - "select"    : bouton qui cycle entre plusieurs positions (ex. BANK A/B)
 * - "momentary": bouton poussoir sans état mémorisé (affichage seul)
 */
(function (global) {
  const MODULES = {
    brains: {
      id: 'brains',
      name: 'BRAINS',
      brand: 'Behringer',
      hp: 16,
      category: 'Oscillateur multi-moteurs',
      description:
        '24 modes de synthèse (25e mode : oscilloscope), écran OLED, inspiré du Mutable Instruments Plaits.',
      controls: [
        { id: 'freq', label: 'FREQ', type: 'knob', default: 50 },
        { id: 'timbre', label: 'TIMBRE', type: 'knob', default: 50 },
        { id: 'harmonics', label: 'HARMONICS', type: 'knob', default: 50 },
        { id: 'morph', label: 'MORPH', type: 'knob', default: 50 },
        { id: 'timbreCvLevel', label: 'TIMBRE CV LEVEL', type: 'knob', default: 0 },
        { id: 'morphCvLevel', label: 'MORPH CV LEVEL', type: 'knob', default: 0 },
        { id: 'fmCvLevel', label: 'FM CV LEVEL', type: 'knob', default: 0 },
        { id: 'bank', label: 'BANK', type: 'select', options: ['A', 'B'], default: 0 },
        { id: 'model', label: 'MODEL', type: 'momentary' },
      ],
      inputs: [
        { id: 'voct', label: 'V/OCT' },
        { id: 'trig', label: 'TRIG' },
        { id: 'level', label: 'LEVEL' },
        { id: 'fmCv', label: 'FM CV' },
        { id: 'timbreCv', label: 'TIMBRE CV' },
        { id: 'harmonicsCv', label: 'HARMONICS CV' },
        { id: 'morphCv', label: 'MORPH CV' },
        { id: 'modelCv', label: 'MODEL CV' },
      ],
      outputs: [
        { id: 'out1', label: 'OUT 1' },
        { id: 'out2', label: 'OUT 2' },
      ],
    },

    abacus: {
      id: 'abacus',
      name: 'ABACUS',
      brand: 'Behringer',
      hp: 20,
      category: 'Analogue music computer',
      description:
        'Enveloppes et LFO jusqu’à 25 minutes, rise/fall, cycling, sorties SUM, OR et inversée. Inspiré du Make Noise Maths / Buchla 257 et 281.',
      controls: [
        { id: 'ch1Rise', label: 'CH1 RISE TIME', type: 'knob', default: 50 },
        { id: 'ch1Fall', label: 'CH1 FALL TIME', type: 'knob', default: 50 },
        { id: 'ch1Response', label: 'CH1 RESPONSE', type: 'knob', default: 50 },
        { id: 'ch1Attenuverter', label: 'CH1 ATTENUVERTER', type: 'knob', default: 100 },
        { id: 'ch1Cycle', label: 'CH1 CYCLE', type: 'toggle', default: false },
        { id: 'ch2Attenuverter', label: 'CH2 ATTENUVERTER', type: 'knob', default: 50 },
        { id: 'ch3Attenuverter', label: 'CH3 ATTENUVERTER', type: 'knob', default: 50 },
        { id: 'ch4Rise', label: 'CH4 RISE TIME', type: 'knob', default: 50 },
        { id: 'ch4Fall', label: 'CH4 FALL TIME', type: 'knob', default: 50 },
        { id: 'ch4Response', label: 'CH4 RESPONSE', type: 'knob', default: 50 },
        { id: 'ch4Attenuverter', label: 'CH4 ATTENUVERTER', type: 'knob', default: 100 },
        { id: 'ch4Cycle', label: 'CH4 CYCLE', type: 'toggle', default: false },
      ],
      inputs: [
        { id: 'ch1Cv', label: 'CH1 CV' },
        { id: 'ch1Trig', label: 'CH1 TRIG' },
        { id: 'ch1RiseCv', label: 'CH1 RISE CV' },
        { id: 'ch1FallCv', label: 'CH1 FALL CV' },
        { id: 'ch1BothCv', label: 'CH1 BOTH CV' },
        { id: 'ch1CycleTrig', label: 'CH1 CYCLE TRIG' },
        { id: 'ch2Cv', label: 'CH2 CV' },
        { id: 'ch3Cv', label: 'CH3 CV' },
        { id: 'ch4Cv', label: 'CH4 CV' },
        { id: 'ch4Trig', label: 'CH4 TRIG' },
        { id: 'ch4RiseCv', label: 'CH4 RISE CV' },
        { id: 'ch4FallCv', label: 'CH4 FALL CV' },
        { id: 'ch4BothCv', label: 'CH4 BOTH CV' },
        { id: 'ch4CycleTrig', label: 'CH4 CYCLE TRIG' },
      ],
      outputs: [
        { id: 'ch1Out', label: 'CH1 OUT' },
        { id: 'ch1Unity', label: 'CH1 UNITY OUT' },
        { id: 'ch1Eor', label: 'CH1 END OF RISE' },
        { id: 'ch2Out', label: 'CH2 OUT' },
        { id: 'ch3Out', label: 'CH3 OUT' },
        { id: 'ch4Out', label: 'CH4 OUT' },
        { id: 'ch4Eoc', label: 'CH4 END OF CYCLE' },
        { id: 'sum', label: 'SUM OUT' },
        { id: 'or', label: 'OR OUT' },
        { id: 'inv', label: 'INV OUT' },
      ],
    },

    skies: {
      id: 'skies',
      name: 'SKIES',
      brand: 'Behringer',
      hp: 18,
      category: 'Processeur granulaire',
      description:
        'Granularisation en temps réel du signal du modular (buffer stéréo ou mono), inspiré du Mutable Instruments Clouds.',
      controls: [
        { id: 'position', label: 'POSITION', type: 'knob', default: 50 },
        { id: 'size', label: 'SIZE', type: 'knob', default: 50 },
        { id: 'pitch', label: 'PITCH', type: 'knob', default: 50 },
        { id: 'inputGain', label: 'INPUT GAIN', type: 'knob', default: 50 },
        { id: 'density', label: 'DENSITY', type: 'knob', default: 50 },
        { id: 'texture', label: 'TEXTURE', type: 'knob', default: 50 },
        { id: 'blend', label: 'BLEND', type: 'knob', default: 50 },
        { id: 'freeze', label: 'FREEZE', type: 'toggle', default: false },
        { id: 'parameter', label: 'PARAMETER', type: 'momentary' },
        { id: 'saveLoad', label: 'SAVE/LOAD', type: 'momentary' },
      ],
      inputs: [
        { id: 'inL', label: 'IN L' },
        { id: 'inR', label: 'IN R' },
        { id: 'freezeTrig', label: 'FREEZE TRIGGER' },
        { id: 'trig', label: 'TRIGGER' },
        { id: 'positionCv', label: 'POSITION CV' },
        { id: 'sizeCv', label: 'SIZE CV' },
        { id: 'voct', label: 'V/OCT' },
        { id: 'densityCv', label: 'DENSITY CV' },
        { id: 'textureCv', label: 'TEXTURE CV' },
        { id: 'blendCv', label: 'BLEND CV' },
      ],
      outputs: [
        { id: 'outL', label: 'OUT L' },
        { id: 'outR', label: 'OUT R' },
      ],
    },

    surges: {
      id: 'surges',
      name: 'SURGES',
      brand: 'Behringer',
      hp: 8,
      category: 'Filtre multimode',
      description:
        'Filtre « liquid » passe-haut, passe-bande et passe-bas (2 ou 4 pôles), inspiré du Mutable Instruments Ripples. 18 Hz à 18 kHz.',
      controls: [
        { id: 'freq', label: 'FREQ', type: 'knob', default: 50 },
        { id: 'reso', label: 'RESO', type: 'knob', default: 0 },
        { id: 'freqCv', label: 'FREQ CV', type: 'knob', default: 50 },
        { id: 'in1Level', label: 'IN 1 LEVEL', type: 'knob', default: 50 },
        { id: 'poles', label: 'SLOPE BP/LP', type: 'select', options: ['2 pôles', '4 pôles'], default: 1 },
      ],
      inputs: [
        { id: 'in1', label: 'IN 1' },
        { id: 'in2', label: 'IN 2' },
        { id: 'freqCvIn', label: 'FREQ CV' },
        { id: 'resCv', label: 'RES CV' },
        { id: 'lpVcaCv', label: 'LP VCA CV' },
      ],
      outputs: [
        { id: 'hp', label: 'HP OUT' },
        { id: 'bp', label: 'BP OUT' },
        { id: 'lp', label: 'LP OUT' },
      ],
    },

    envelope140: {
      id: 'envelope140',
      name: '140 DUAL ENVELOPE / LFO',
      brand: 'Behringer',
      hp: 16,
      category: 'Double enveloppe ADSR / LFO',
      description:
        'Deux générateurs d’enveloppe ADSR indépendants et un LFO (5 formes d’onde), reproduction du Roland System 100M 140.',
      controls: [
        { id: 'env1Attack', label: 'ENV 1 ATTACK', type: 'knob', default: 20 },
        { id: 'env1Decay', label: 'ENV 1 DECAY', type: 'knob', default: 40 },
        { id: 'env1Sustain', label: 'ENV 1 SUSTAIN', type: 'knob', default: 70 },
        { id: 'env1Release', label: 'ENV 1 RELEASE', type: 'knob', default: 40 },
        { id: 'env1Gate', label: 'ENV 1 MANUAL GATE', type: 'momentary' },
        { id: 'env2Attack', label: 'ENV 2 ATTACK', type: 'knob', default: 20 },
        { id: 'env2Decay', label: 'ENV 2 DECAY', type: 'knob', default: 40 },
        { id: 'env2Sustain', label: 'ENV 2 SUSTAIN', type: 'knob', default: 70 },
        { id: 'env2Release', label: 'ENV 2 RELEASE', type: 'knob', default: 40 },
        { id: 'env2Gate', label: 'ENV 2 MANUAL GATE', type: 'momentary' },
        { id: 'lfoFreq', label: 'LFO FREQUENCY', type: 'knob', default: 50 },
        { id: 'lfoDelay', label: 'LFO DELAY', type: 'knob', default: 0 },
        { id: 'lfoRange', label: 'FREQ RANGE', type: 'select', options: ['LOW', 'MID', 'HIGH'], default: 1 },
        { id: 'lfoWave', label: 'WAVEFORM', type: 'select', options: ['Sine', 'Triangle', 'Pulse', 'Saw', 'Rev saw'], default: 0 },
        { id: 'lfoLevel', label: 'OUTPUT LEVEL', type: 'select', options: ['1 V', '10 V'], default: 1 },
      ],
      inputs: [
        { id: 'env1GateIn', label: 'ENV 1 GATE IN' },
        { id: 'env2GateIn', label: 'ENV 2 GATE IN' },
        { id: 'lfoFreqCv', label: 'LFO FREQ CV' },
        { id: 'lfoTrig', label: 'EXT LFO TRIGGER' },
      ],
      outputs: [
        { id: 'env1Out', label: 'ENV 1 OUT' },
        { id: 'env2Out', label: 'ENV 2 OUT' },
        { id: 'envInv', label: 'ENV INV OUT' },
        { id: 'lfoOut', label: 'LFO OUT +' },
        { id: 'lfoOutInv', label: 'LFO OUT −' },
      ],
    },
  };

  const CABLE_COLORS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#fabed4', '#469990'];

  global.EURORACK_MODULES = MODULES;
  global.EURORACK_CABLE_COLORS = CABLE_COLORS;
})(typeof window !== 'undefined' ? window : globalThis);
