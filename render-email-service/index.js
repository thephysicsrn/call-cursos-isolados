import { createEmailApp } from './src/app.js';

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const app = createEmailApp();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`CaLL Online Render Email Service rodando na porta ${PORT}`);
});
