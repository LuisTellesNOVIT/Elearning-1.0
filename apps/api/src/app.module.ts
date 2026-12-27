import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccesoModule } from './acceso/acceso.module.js';
import { ActivacionModule } from './activacion/activacion.module.js';
import { AuditoriaModule } from './auditoria/auditoria.module.js';
import { BaseDatosModule } from './base-datos/base-datos.module.js';
import { CatalogoModule } from './cursos/catalogo/catalogo.module.js';
import { CertificacionModule } from './certificacion/certificacion.module.js';
import { CONFIGURACION, type Configuracion } from './configuracion/configuracion.js';
import { EncuestasModule } from './encuestas/encuestas.module.js';
import { EvaluacionModule } from './evaluacion/evaluacion.module.js';
import { GestionCursosModule } from './cursos/gestion/gestion-cursos.module.js';
import { LeadsModule } from './leads/leads.module.js';
import { PracticasModule } from './practicas/practicas.module.js';
import { RepasosModule } from './repasos/repasos.module.js';
import { MarcasModule } from './marcas/marcas.module.js';
import { LogrosModule } from './logros/logros.module.js';
import { InicioModule } from './inicio/inicio.module.js';
import { InfraestructuraModule } from './infraestructura/infraestructura.module.js';
import { IntegracionesModule } from './integraciones/integraciones.module.js';
import { ObservabilidadModule } from './observabilidad/observabilidad.module.js';
import { MatriculaModule } from './matricula/matricula.module.js';
import { NotificacionesModule } from './notificaciones/notificaciones.module.js';
import { OrganizacionModule } from './organizacion/organizacion.module.js';
import { ProgresoModule } from './progreso/progreso.module.js';
import { ReportesModule } from './reportes/reportes.module.js';
import { ResenasModule } from './resenas/resenas.module.js';
import { RutasModule } from './rutas/rutas.module.js';
import { SaludController } from './salud/salud.controller.js';
import { ComunidadesModule } from './comunidades/comunidades.module.js';
import { ComunidadesPortalModule } from './comunidades/comunidades-portal.module.js';
import { CifradoModule } from './seguridad/cifrado.module.js';
import { GuardAlcance } from './seguridad/guard-alcance.js';
import { SsoModule } from './sso/sso.module.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';

@Module({})
export class AppModule {
  static registrar(config: Configuracion): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        InfraestructuraModule.registrar(config),
        BaseDatosModule.registrar(config),
        // T-61 (#380): alertas por correo al equipo NOVIT y vigilancia de los schedules.
        ObservabilidadModule,
        CifradoModule.registrar(config),
        // RN-SEG-12: registro y depuración diaria a los 2 años (decisión #102, #141).
        AuditoriaModule,
        SsoModule,
        AccesoModule,
        OrganizacionModule,
        UsuariosModule,
        // HU-A04 (#68): banco de preguntas.
        EvaluacionModule,
        // Etapa 1 · Aprender: lecturas del catálogo y base de la matrícula (HU-T03, #63).
        CatalogoModule,
        MatriculaModule,
        ResenasModule,
        // HU-T05 (#65): reproductor de lecciones, avance y notas personales.
        ProgresoModule,
        // HU-T02 (#62): Inicio del trabajador (solo lectura).
        InicioModule,
        // HU-A03 (#67): escrituras de cursos, archivos y SCORM.
        GestionCursosModule.registrar(config),
        // Etapa 2 · Certificar (T-23, #192): módulos del modelo de datos, vacíos hasta sus historias.
        CertificacionModule,
        ReportesModule,
        NotificacionesModule,
        IntegracionesModule,
        // Etapa 3 · Integrar y operar (T-25, #223): módulos del modelo de datos, vacíos hasta sus
        // historias. Emifast y automatizaciones van dentro de integraciones y notificaciones.
        RutasModule,
        EncuestasModule,
        ActivacionModule,
        // Etapa 4 · Comunidad y gestión (T-33, #262): módulos del modelo de datos. Comunidades (HU-T09)
        // y logros (HU-T10) traen la membresía, el libro de puntos y sus jobs; leads (HU-S03), vacío.
        // La consola de clientes (HU-S01) va en organizacion, con alta-empresa.ts.
        ComunidadesModule,
        LogrosModule,
        ComunidadesPortalModule,
        LeadsModule,
        // T-160 (#601): repaso configurable después de aprobar.
        RepasosModule,
        // T-170 (#621): práctica en el puesto.
        PracticasModule,
        // T-172 (#625): marcas de la página de ingreso.
        MarcasModule,
      ],
      controllers: [SaludController],
      providers: [
        { provide: CONFIGURACION, useValue: config },
        // Toda ruta exige sesión y permiso salvo @Publico() (RN-SEG-08, #52).
        { provide: APP_GUARD, useClass: GuardAlcance },
      ],
      exports: [CONFIGURACION],
    };
  }
}
