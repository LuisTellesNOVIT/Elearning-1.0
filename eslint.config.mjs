// Configuración de ESLint compartida por todo el monorepo (flat config).
import js from '@eslint/js';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/salida-vercel/**',
      '**/salida-colas/**',
      '**/.despliegue-vercel/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/.features-gen/**',
      '**/test-results/**',
      '**/src/generado/**',
      '**/next-env.d.ts',
      'docs/especificacion/**',
      '.claude/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Los módulos de NestJS son clases vacías decoradas por diseño.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
  {
    // NestJS usa clases como DTO y opciones; devolver literales tipados con ellas es lo habitual.
    files: ['apps/api/**/*.ts'],
    rules: { '@typescript-eslint/no-unsafe-class-instance-assignment': 'off' },
  },
  {
    // #142 (calidad M1): la API solo consulta la base con la RLS del alcance. El cliente de Prisma
    // vive en BaseDatos (privado) y todo pasa por conAlcance / conContexto / conSistema. Fuera de
    // apps/api/src/base-datos no se crea otro cliente, no se lee `.cliente` de nadie y no se arma
    // SQL con texto ($queryRawUnsafe / $executeRawUnsafe): se usa $queryRaw con plantilla.
    files: ['apps/api/src/**/*.ts'],
    ignores: ['apps/api/src/base-datos/**', 'apps/api/src/**/*.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression[property.name=/^\\$(queryRawUnsafe|executeRawUnsafe)$/], MemberExpression[computed=true][property.value=/^\\$(queryRawUnsafe|executeRawUnsafe)$/]',
          message:
            'SQL armado con texto prohibido fuera de base-datos (#142): usa tx.$queryRaw`…` con parámetros.',
        },
        {
          selector:
            "MemberExpression[property.name='cliente'][object.type!='ThisExpression'], MemberExpression[computed=true][property.value='cliente']",
          message:
            'No uses el cliente de Prisma directo (#142): consulta con BaseDatos.conAlcance, conContexto o conSistema.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@novit/db',
              importNames: ['crearClientePrisma'],
              message:
                'La API crea su único cliente de Prisma en base-datos (#142): inyecta BaseDatos.',
            },
          ],
        },
      ],
    },
  },
  {
    // Pruebas de integración HTTP: supertest tipa `body` como any y cada aserción lo recorre.
    files: ['apps/api/test/**/*.integracion.test.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  // Reglas de Next.js (Core Web Vitals, React, hooks y jsx-a11y) para la web y los componentes.
  ...nextVitals.map((config) => ({
    ...config,
    files: ['apps/web/**/*.{ts,tsx,js,jsx}', 'packages/ui/**/*.{ts,tsx}'],
    settings: { ...config.settings, next: { rootDir: `${import.meta.dirname}/apps/web/` } },
  })),
  {
    files: ['apps/web/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Service worker de la PWA (HU-T13, #86).
    files: ['apps/web/public/sw.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    // @novit/ui no depende de Next.js: sus logos usan <img> con ancho y alto reservados.
    files: ['packages/ui/**/*.{ts,tsx}'],
    rules: { '@next/next/no-img-element': 'off' },
  },
  prettier,
);
