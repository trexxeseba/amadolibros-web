import { onTema } from '../libros-por-encargo.js';

export const onRequest = ctx => onTema(ctx, String(ctx.params?.tema || ''));
