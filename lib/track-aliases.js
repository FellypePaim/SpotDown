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
  // Luz da Minha Vida - Estrela de Ouro - Ao Vivo - Ze Ricardo & Thiago, Cleber & Cauan... (4:08)
  '7zbeQE8e7PI9Me7mESddHU': '2qnJqiH7kvF4iCwSrhnah1',
  // Rumo a Goiania - Ao Vivo em Goiania - Maiara & Maraisa, Leonardo (3:24)
  '2PjtvGv2ZmQfzHQlA8D2nk': '20MogJz5w0KqhfMrL62GxD',
  // Amor de Primavera - Ao Vivo em Goiania - Maiara & Maraisa, Di Paullo & Paulino (3:32)
  '3Af7kvEs4DDBUTpT8C2mRH': '3DrbtEwXN6xcTqRgdGebCM',
  // Vida de Cao - Ao Vivo - Rionegro & Solimoes, Gusttavo Lima (3:42)
  '7GHIrWefUlgKY0DfCGrISw': '1vKPZ3feVm0GemF5a0j4Zd',
  // Vida de Cao - Rionegro & Solimoes, Gusttavo Lima (mesma gravacao, outra entrada) (3:42)
  '50PxMrpHMhcIHjevxG4MvN': '1vKPZ3feVm0GemF5a0j4Zd',
  // Frio da Madrugada - Ao Vivo - Rionegro & Solimoes, Jorge & Mateus (4:28)
  '2MjWC17VDEdgwbK3uMr6Z1': '735oMhxVOdzjldOrUP3JvX',
  // Saudade de Ex - Rionegro & Solimoes, Jorge & Mateus (2:47)
  '10RlJS03Wt3gUR2aSI8AdV': '2kLwzRf2gQghzz8gwWSoQJ',
  // Homem Chora Sim - Ao Vivo - Edy Britto & Samuel, Gusttavo Lima (3:31)
  '1rJxJ8L5nCCsQ0aYTX9RF9': '4BI5bjprvqMzveABbBd4tc',
  // Fiz Tudo Errado / Pedaco da Minha Vida - Ao Vivo - Hugo & Guilherme (3:26)
  '5hu7z8idFXeG7hd9Uh7NhI': '4rteqO5LbcnldUUe8nlrFA',
  // Ponto G / Rosas, Versos e Vinhos / Tudo de Novo (Acustico) - Ao Vivo - Bruno Rosa (5:32)
  '3IAsy4Jn3TQ2iJFJL1HjP0': '5scDtkXr5HDJmlE5B6VHu5',
};

module.exports = { ALIASES };
