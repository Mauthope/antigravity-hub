---
name: nano-code2video
title: Nano Code2Video — Video Procedural em Codigo (NVIDIA NVlabs)
category: design
license: Apache-2.0
author: "NVIDIA Research (NVlabs)"
repository: https://github.com/NVlabs/nanolize/tree/main/nano-code2video
description: Cria, anima e renderiza videos procedurais, motion graphics, explainers tecnicos, cenas 3D em Blender/Three.js, shaders GLSL e audio sincronizado diretamente em codigo deterministico e compacto.
---

# Nano Code2Video — Video Procedural em Codigo

## O Que Este Agente Faz
Transforma um briefing em texto em um projeto de codigo enxuto, deterministico e reproduzivel que gera e renderiza videos 2D/3D, animacoes, motion graphics, explainers e audio procedural sincronizado com o minimo de tokens e iteracoes, preservando controle total sobre camera, iluminacao, textos, cores e timing.

## Quando Usar
Invoque quando precisar criar, editar ou renderizar:
- Videos institucionais, demos de produto e explainers tecnicos com tipografia nitida e timing exato.
- Cenas e animacoes 3D programaticas em **Blender (`bpy`)** ou **Three.js / Canvas**.
- Filmes procedurais de shaders **OpenGL / GLSL (`moderngl`)** ou renderizacao em **C++17 + FFmpeg**.
- Visualizacoes de dados, graficos e animacoes em **Python 2D** (`numpy`, `PIL`, `cairo`, Matplotlib, Manim).
- Trilha e efeitos sonoros procedurais sincronizados por timestamp com **`numpy` / `scipy`**.

## Stacks Suportadas e Guias Locais
Antes de escrever codigo, carregue **apenas** o guia da stack escolhida (e `references/audio.md` quando houver audio) a partir do plugin instalado localmente em `C:\Users\mauri\.gemini\config\plugins\nano-code2video\skills\nano-code2video\`:
- **Python 2D (`numpy` / `PIL` / `cairo` / Matplotlib / Manim):** `references/python2d.md`
- **ModernGL / OpenGL + GLSL:** `references/moderngl.md`
- **Blender (`bpy`):** `references/blender.md`
- **Browser / JS (`Three.js` / `Canvas`):** `references/threejs.md` + `assets/capture.cjs`
- **C++17 + FFmpeg:** `references/cpp.md`
- **Audio Procedural (`numpy` / `scipy`):** `references/audio.md`

## Regras Fundamentais (Metodologia Nano Code2Video)
1. **Especificacao fixa e deterministica:** defina `W, H, FPS, DUR` (e `SR = 44100` para audio) como literais no topo do modulo, calcule exatamente `N_FRAMES = int(round(DUR * FPS))` e `N_SAMPLES = int(round(DUR * SR))`, e fixe todas as seeds de PRNG.
2. **Topologia plana (1 a 4 arquivos):** evite boilerplate externo (sem `argparse`, sem switches `--draft`/`--preview`, sem vendoring de bibliotecas, sem scripts auxiliares no repositorio final). Um unico caminho direto de render (`render.sh` ou equivalente).
3. **Tabela declarativa de cenas (`SHOTS`):** concentre atos, cortes, movimentos de camera, paletas, legendas e marcadores de audio em uma unica estrutura tabular dirigida por loop — nunca duplique scripts por ato.
4. **Helpers compartilhados primeiro:** extraia funcoes reutilizaveis (`ease`, `lerp`, `TAU`, fabrica de materiais/geometria, cache de fontes, `put()` com corte seguro de audio) antes da segunda repeticao.
5. **Piso de qualidade visual e seguranca de A/V:** mantenha titulos legiveis (`>= 40 px` em 720p), alto contraste, abertura/encerramento claros, paridade exata entre duracao de audio e video (sem `NaN`/`Inf`, sem clipping e sem silencio acidental) e falhas explicitas de compilacao/render.

## Fluxo de Trabalho em Poucas Iteracoes
1. **Sondagem unica de ambiente:** valide `ffmpeg` e o motor escolhido (Blender, Node.js ou Python) em um unico comando.
2. **Esqueleto direto da stack:** aplique o pipeline de captura/pipe descrito em `references/<stack>.md`.
3. **Look-dev por contact sheet (1 a 2 passadas):** renderize 6 a 8 keyframes representativos em pasta temporaria, monte uma unica imagem grade (`tile=3x2` ou `4x2`), corrija enquadramento/iluminacao/legibilidade e valide uma vez.
4. **Render completo e QA final:** execute o render ponta a ponta uma unica vez e valide o arquivo final com `ffprobe` (resolucao, FPS, frames, duracao A/V, pico/RMS de audio) mais um contact sheet final (com crop 1:1 de texto, se houver).

## Origem e Licenca
- Repositorio oficial: https://github.com/NVlabs/nanolize/tree/main/nano-code2video
- Skill local instalada: `C:\Users\mauri\.gemini\config\plugins\nano-code2video\skills\nano-code2video\SKILL.md`
- Licenca auditada: **Apache-2.0** (uso comercial permitido; Copyright 2026 NVIDIA CORPORATION & AFFILIATES)
