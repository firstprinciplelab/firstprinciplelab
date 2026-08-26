import data from './data.js';

const es = Object.freeze({
  locale: 'es',
  fallback: 'en',
  version: '2.0.0',
  source: 'RawNode curated synthetic dataset',
  syntheticOnly: true,
  data: Object.freeze({
    ...data,
    tlds: Object.freeze(['com', 'es', 'net', 'org']),
    protocols: Object.freeze(['https']),
    roles: Object.freeze(['usuario', 'editor', 'gerente', 'administrador', 'soporte']),
    permissions: Object.freeze(['usuarios.leer', 'usuarios.escribir', 'articulos.leer', 'articulos.escribir']),
    productAdjectives: Object.freeze(['Esencial', 'Premium', 'Compacto', 'Inteligente', 'Moderno', 'Duradero']),
    productNouns: Object.freeze(['Cuaderno', 'Mochila', 'Auriculares', 'Lámpara', 'Botella', 'Teclado']),
    colors: Object.freeze(['negro', 'blanco', 'azul', 'verde', 'rojo', 'gris']),
    eventNames: Object.freeze(['usuario.registrado', 'usuario.autenticado', 'pagina.vista', 'pedido.completado'])
  })
});

export default es;
