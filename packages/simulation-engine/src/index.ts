import type { EngineMetadata } from '@nascente/shared-types';

export * from './ports/flood-simulation-engine.port.js';

export const SCS_CN_GRID_ENGINE_METADATA: EngineMetadata = {
  id: 'scs-cn-grid-v1',
  name: 'SCS-CN + Escoamento Celular 2D Simplificado',
  version: '0.1.0-educational',
  isCalibrated: false,
  isEducationalPrototype: true,
  assumptions: [
    'Infiltração estimada pelo método SCS-CN (Curve Number) em condição média de umidade antecedente (AMC II) com abstração inicial Ia = 0,2 × S.',
    'Grade regular pequena com escoamento superficial 2D simplificado guiado pela diferença de nível da superfície livre (elevação + lâmina d’água) e rugosidade de Manning.',
    'Reflorestamento altera os parâmetros da célula interceptada (redução do Curve Number e aumento da rugosidade superficial).',
    'Conservação estrita de massa entre chuva precipitada, infiltração, armazenamento na grade e saída pelas bordas/exutório.',
  ],
  limitations: [
    'Protótipo educativo NÃO calibrado com medições fluviométricas ou pluviométricas reais.',
    'NÃO deve ser utilizado para decisões de emergência, defesa civil, seguros ou projetos de engenharia.',
    'Não resolve as equações completas de Saint-Venant 2D (inércia/momento) — previsto para futura substituição por HEC-RAS 2D.',
    'Não modela drenagem urbana subterrânea (galerias, bueiros), pontes, barragens, evapotranspiração durante o evento nem fluxo subterrâneo.',
  ],
};
