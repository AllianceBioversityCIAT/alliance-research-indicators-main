// @akili-spec institutional-performance/kpi-reporting
import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';

/** R5 body: only the version read. A report that does not exist cannot be reopened, so no `null` here. */
export class ReopenReportDto {
  @ApiProperty({
    type: Number,
    description: 'The report version the client read',
  })
  @IsInt()
  @Min(1)
  rowVersion!: number;
}
