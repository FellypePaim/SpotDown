'use strict';

// Algumas faixas foram removidas e relistadas no Spotify com um ID novo: o
// ID antigo devolve HTTP 403 em /playplay/v1/key para todos os formatos
// ("Spotify refused the license for every available format ... re-listed
// under a new ID"). Aqui mapeamos ID antigo -> ID atual da mesma gravacao
// (mesmo titulo, artistas e duracao). O MP3 continua salvo com o ID antigo
// (e com as tags/capa da faixa original); so o audio vem do ID novo.
//
// Como achar o novo ID: pesquisar "Nome da faixa + artista" no Google e abrir
// o resultado do open.spotify.com/track/... que nao seja o ID antigo.
const ALIASES = {
  // Procedimento do Rincon - DJ BOSS, Mc Delux, RODAGEM (2:24)
  '3K0WsgizQziABbby3EYW5R': '1wGh16L6HuUwD1mfsnrLrd',
  // Mega Catuca Elas No Clima - DJ Petroski, Mc Th, DJ FRACARI, FARIAS (3:00)
  // (o ID novo e a outra entrada da mesma playlist, posicao 20)
  '3BUks2eZbOvjlLwMGf3rtl': '2P6pCJUJvHStQ7py3gbOl7',
  // Medley das Camionetes - CountryBeat (2:13)
  '5gyncqgMMNrKFeflBb0XBy': '1tfvTGBW4ygnICmGMVw9Ej',
};

module.exports = { ALIASES };
