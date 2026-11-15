import { describe, expect, it } from 'vitest'
import { destinoSeguro } from '../src/http/autenticacao'

/** Redirecionamento depois do login: só caminho interno (1.5.0, revalidação). */
describe('destinoSeguro', () => {
  it('aceita caminho interno', () => {
    expect(destinoSeguro('/clientes/cli_1?x=1')).toBe('/clientes/cli_1?x=1')
  })
  it('recusa endereço externo, protocolo relativo e barra invertida', () => {
    for (const v of ['https://site.com', '//site.com', '/\\site.com', 'site.com', '', null, 42]) expect(destinoSeguro(v)).toBe('/')
  })
  it('recusa caracteres de controle (o navegador apaga tab/quebra de linha e "/\\t/site.com" viraria "//site.com")', () => {
    for (const v of ['/\t/site.com', '/\n/site.com', '/\r/site.com', '/\u0000x', '/\u007fx']) expect(destinoSeguro(v)).toBe('/')
  })
  it('limita o tamanho', () => {
    expect(destinoSeguro('/' + 'a'.repeat(900))).toHaveLength(500)
  })
})
