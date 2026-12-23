import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseAgentDetails } from '../dist/lib/db.js';

describe('Antigravity Hub - Extração de Criador, Stubs e Descrições Úteis', () => {
  test('Deve ignorar stub apontando para CLAUDE.md (ex: AGENTS.md do Hyperframes)', () => {
    const stubAgentsMd = `# AGENTS.md

The instructions for this repo live in CLAUDE.md, and they apply to every agent working here regardless of which tool it runs under.

Read that file. This one is a pointer rather than a copy on purpose.
`;
    const details = parseAgentDetails(stubAgentsMd, 'hyperframes');
    assert.ok(
      !details.originalWhatItDoes.includes('CLAUDE.md'),
      'Não deve extrair frase de ponteiro CLAUDE.md como descrição útil'
    );
  });

  test('Deve extrair description multilinha YAML, author e repository do frontmatter', () => {
    const skillMd = `---
name: database-migrations
author: Acme DevTools (@acmedev)
repository: https://github.com/acmedev/db-migrations
description: >-
  Creates, validates, and applies PostgreSQL schema migrations using Prisma.
  Use when adding tables or altering columns safely.
license: MIT
---

# Database Migrations

## Capabilities
- Generate deterministic SQL diffs
`;
    const details = parseAgentDetails(skillMd, 'database-migrations');
    assert.equal(details.author, 'Acme DevTools (@acmedev)');
    assert.equal(details.authorUrl, 'https://github.com/acmedev');
    assert.equal(details.discoveredSourceUrl, 'https://github.com/acmedev/db-migrations');
    assert.match(details.originalWhatItDoes, /Creates, validates, and applies PostgreSQL/);
  });

  test('Deve pular badges, HTML e comandos de instalação ao extrair descrição de README', () => {
    const readmeMd = `# Awesome Skill

<p align="center"><img src="logo.png" alt="Logo" /></p>

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

\`\`\`bash
npx awesome-skill init
\`\`\`

Automated code review assistant that detects N+1 queries and security regressions in TypeScript APIs.
`;
    const details = parseAgentDetails(readmeMd, 'awesome-skill');
    assert.match(details.originalWhatItDoes, /Automated code review assistant/);
    assert.ok(!details.originalWhatItDoes.includes('shields.io'));
    assert.ok(!details.originalWhatItDoes.includes('<p align'));
  });
});
