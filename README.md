# Nascente

> *"Simule hoje, recupere para o amanhã."*

Plataforma web educativa para simulação hidrológica em pequenas bacias hidrográficas e comparação do impacto de ações de reflorestamento e restauração florestal sobre área alagada, profundidade e volume escoado.

> **Aviso Educativo:** Este projeto é um protótipo educativo com modelo simplificado e **não calibrado** para dados reais de campo. **Não deve ser utilizado para alertas, defesa civil ou decisões de emergência.** Quaisquer dados de exemplo fornecidos pela aplicação são explicitamente fictícios.

---

## Stack Tecnológica

- **Linguagem:** TypeScript em todo o monorepo
- **Frontend:** React, Vite, MapLibre GL JS e Tailwind CSS
- **Backend:** Node.js com NestJS
- **Banco de Dados:** PostgreSQL com PostGIS
- **Fila de Simulações:** BullMQ com Redis
- **Infraestrutura Local:** Docker Compose

---

## Estrutura do Projeto

```text
nascente/
├── apps/
│   ├── api/                    # API NestJS, integração PostGIS e fila BullMQ
│   └── web/                    # Interface React + Vite + MapLibre GL JS
├── packages/
│   ├── shared-types/           # Contratos TypeScript, catálogo SCS-CN e legendas
│   └── simulation-engine/      # Motor de simulação desacoplado (porta pronta para HEC-RAS 2D)
├── infra/
│   └── postgres/               # Script de inicialização das extensões PostGIS
└── docker-compose.yml
```

---

## Como Executar Localmente

### Pré-requisitos

- Node.js 20+ e npm
- Docker e Docker Compose (para PostgreSQL + PostGIS e Redis)

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar variáveis de ambiente e subir a infraestrutura

```bash
cp .env.example .env
npm run infra:up
```

### 3. Compilar os pacotes compartilhados

```bash
npm run build:packages
```

### 4. Iniciar API e Frontend

Em um terminal:

```bash
npm run dev:api
```

Em outro terminal:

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
| `npm run dev:api` | Executa a API NestJS em modo desenvolvimento |
| `npm run dev:web` | Executa o frontend Vite em modo desenvolvimento |
