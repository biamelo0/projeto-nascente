# Nascente

> *"Simule hoje, recupere para o amanhã."*

Plataforma web educativa que simula enchentes em pequenas bacias hidrográficas e compara o efeito de reflorestar e restaurar áreas sobre área alagada, profundidade da água, volume escoado e pico de vazão.

> **Aviso Educativo:** Este projeto é um protótipo educativo com modelo hidrológico simplificado e **não calibrado** para dados reais de campo. **Não deve ser utilizado para alertas, defesa civil ou decisões de emergência.** A bacia de exemplo embutida (`Microbacia Ribeirão Claro — Dados Fictícios`) é inteiramente sintética.

---

## Fluxo Principal

**Ver onde alaga → escolher onde recuperar → comparar cenários → acompanhar o resultado.**

1. **Área:** selecione **qualquer terreno real no mapa** (baixando relevo real SRTM/Copernicus via AWS Terrarium DEM + rios e uso do solo reais do OpenStreetMap/Overpass, com busca de cidades no Brasil), importe seus próprios arquivos GIS (`.asc`, `.json`, `.geojson`) ou explore a microbacia de exemplo fictícia.
2. **Chuva:** configure volume total (`mm`), duração (`h`) e distribuição temporal (pico central ou uniforme) com prévia de hietograma.
3. **Simulação Animada:** fila assíncrona via BullMQ/Redis com visualização fluida interpolada em tempo real (cor + isolinhas + padrões acessíveis) e inspeção por cursor.
4. **Reflorestamento:** desenhe polígonos diretamente no mapa, escolha a cobertura restaurada (Mata Ciliar, Floresta Nativa, Sistema Agroflorestal) e ajuste `CN` / Manning `n`.
5. **Comparação Antes × Depois:** divisor deslizante sincronizado sobre o mapa com reprodução simultânea na linha do tempo e cartões de redução percentual.

---

## Stack Tecnológica

- **Linguagem:** TypeScript em todo o monorepo
- **Frontend:** React, Vite, MapLibre GL JS e Tailwind CSS
- **Backend:** Node.js com NestJS
- **Banco de Dados:** PostgreSQL 16 com PostGIS 3.4
- **Fila de Simulações:** BullMQ com Redis 7
- **Testes:** Vitest (incluindo testes de conservação estrita de volume de água)
- **Infraestrutura Local:** Docker Compose

---

## Estrutura do Monorepo

```text
nascente/
├── apps/
│   ├── api/                    # API NestJS, PostGIS, parsers GIS e worker BullMQ
│   └── web/                    # Interface React + Vite + MapLibre GL JS
├── packages/
│   ├── shared-types/           # Contratos TypeScript, catálogo SCS-CN e legendas
│   └── simulation-engine/      # Motor de simulação desacoplado (porta pronta para HEC-RAS 2D)
├── infra/
│   └── postgres/               # Extensões PostGIS e uuid-ossp
└── docker-compose.yml
```

---

## Motor de Simulação — Premissas e Limitações

O pacote `@nascente/simulation-engine` é isolado pela interface `FloodSimulationEngine`, permitindo substituir o modelo inicial por motores hidráulicos completos como o **HEC-RAS 2D** sem alterar API ou interface.

- **Premissas:** infiltração via método **SCS-CN** (AMC II, $I_a = 0{,}2 S$) acoplada a escoamento superficial celular 2D simplificado guiado pela superfície livre ($z + h$) e rugosidade de Manning, com conservação estrita de massa.
- **Limitações:** não calibrado; não resolve equações completas de Saint-Venant 2D; não representa drenagem subterrânea, galerias, bueiros ou barragens; uso exclusivamente educativo.

---

## Como Executar Localmente

### Pré-requisitos

- Node.js 20+ e npm
- Docker Desktop (Docker Compose)

### 1. Instalar dependências e compilar pacotes

```bash
npm install
npm run build:packages
```

### 2. Configurar variáveis de ambiente e subir PostGIS + Redis

```bash
cp .env.example .env
npm run infra:up
```

### 3. Iniciar Backend e Frontend (em dois terminais)

Terminal 1:

```bash
npm run dev:api
```

Terminal 2:

```bash
npm run dev:web
```

- **Aplicação Web:** `http://localhost:5173`
- **Healthcheck da API:** `http://localhost:3001/api/health`

---

## Scripts Disponíveis

| Script | Descrição |
| --- | --- |
| `npm run infra:up` | Sobe PostgreSQL (PostGIS) e Redis via Docker Compose |
| `npm run infra:down` | Encerra os containers locais |
| `npm run build` | Compila todos os pacotes e aplicações |
| `npm run typecheck` | Valida a tipagem TypeScript em todo o monorepo |
| `npm test` | Executa testes unitários e de conservação de volume de água |
| `npm run dev:api` | Executa a API NestJS + worker BullMQ em modo desenvolvimento |
| `npm run dev:web` | Executa o frontend Vite em modo desenvolvimento |
