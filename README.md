# Arquivo de filmes

Site pessoal para consultar um arquivo de filmes, com pesquisa, listas, tags e notas. Pode ser instalado no telemóvel.

Este repositório tem só o código. O catálogo e as notas estão numa base de dados Firebase, fechada por palavra-passe. Nunca juntar aqui o ficheiro do catálogo.

- `index.html`, `style.css`, `app.js`: as páginas.
- `entrada.js`: entrada por palavra-passe, ligação à Firebase e cópia local dos dados.
- `config.js`: ligação ao projeto Firebase. Estes valores não são secretos.
- `regras.json`: modelo das regras da Realtime Database. Trocar `UID_1` e `UID_2` pelos identificadores das duas contas. A conta `robo@` só chega ao catálogo e aos registos do Letterboxd.
- `sw.js`, `manifest.webmanifest`, `icones/`: instalação e uso sem internet.
- `vendor/firebase.js`: SDK da Firebase 13.5.1, só com as funções usadas (feito com esbuild).

Dados e imagens dos filmes: TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
