import { Module } from '@nestjs/common';
import { RealTerrainService } from '../gis/real-terrain.service.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  controllers: [ProjectsController],
  providers: [RealTerrainService, ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
