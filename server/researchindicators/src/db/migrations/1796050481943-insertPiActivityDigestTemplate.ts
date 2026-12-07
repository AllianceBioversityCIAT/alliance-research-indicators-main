import { MigrationInterface, QueryRunner } from 'typeorm';
import { TemplateEnum } from '../../domain/shared/auxiliar/template/enum/template.enum';

/**
 * Single source of truth for the seeded HTML (KZ-001 guard).
 *
 * The on-disk mirror at
 * `../../domain/shared/auxiliar/template/template/pi-activity-digest.html`
 * is committed for human review/diffability only. It is never read by the
 * running application. A sibling spec
 * (`pi-activity-digest.template.spec.ts`) imports this exact constant and
 * asserts the disk file is byte-identical to it, so the two can never
 * silently drift — if someone edits one side without the other, that spec
 * fails.
 */
export const PI_ACTIVITY_DIGEST_TEMPLATE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>{{subject}}</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#f5f7f6;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;">
    <div style="max-width:640px;margin:0 auto;background-color:#ffffff;padding:24px;border:1px solid #d9e2dc;">
      <p style="margin:0 0 16px;">Hello,</p>
      <p style="margin:0 0 16px;">This digest summarizes relevant reporting activity across the portfolio of projects under your responsibility since the previous update.</p>
      <h2 style="margin:24px 0 8px;font-size:18px;line-height:1.3;color:#0f3d32;">Portfolio Overview</h2>
      <ul style="margin:0 0 16px;padding-left:20px;">
        {{#each overview}}
        <li style="margin:0 0 4px;">{{label}}: {{value}}</li>
        {{/each}}
      </ul>
      {{#if countsOnly}}
      <p style="margin:0 0 16px;">There were no changes or pending tasks in your projects during this period.</p>
      {{/if}}
      {{#if show.actionRequired}}
      <h2 style="margin:24px 0 8px;font-size:18px;line-height:1.3;color:#0f3d32;">Action Required</h2>
      <ul style="margin:0 0 16px;padding-left:20px;">
        {{#each actionRequired}}
        <li style="margin:0 0 4px;">{{text}}{{#if url}} | <a href="{{url}}">{{linkLabel}}</a>{{/if}}</li>
        {{/each}}
      </ul>
      {{/if}}
      {{#if show.activity}}
      <h2 style="margin:24px 0 8px;font-size:18px;line-height:1.3;color:#0f3d32;">Activity Since Last Digest</h2>
      <ul style="margin:0 0 16px;padding-left:20px;">
        {{#each activity}}
        <li style="margin:0 0 4px;">{{text}}{{#if url}} | <a href="{{url}}">{{linkLabel}}</a>{{/if}}</li>
        {{/each}}
      </ul>
      {{/if}}
      {{#if show.noResults}}
      <h2 style="margin:24px 0 8px;font-size:18px;line-height:1.3;color:#0f3d32;">Projects with No Results Reported</h2>
      <ul style="margin:0 0 16px;padding-left:20px;">
        {{#each noResults}}
        <li style="margin:0 0 4px;">{{text}}{{#if url}} | <a href="{{url}}">{{linkLabel}}</a>{{/if}}</li>
        {{/each}}
      </ul>
      {{/if}}
      <p style="margin:24px 0 16px;"><strong>View Additional Details in STAR -</strong> {{#if openStarUrl}}<a href="{{openStarUrl}}">Open STAR</a>{{/if}}</p>
      <p style="margin:0 0 16px;">This digest is shared with the Project PI and all reporting delegates to provide a consolidated view of reporting activity, approvals, delegate management changes, and synchronization status across the project portfolio.</p>
      <p style="margin:0;">Kind regards,<br />STAR Reporting Team</p>
    </div>
  </body>
</html>
`;

export class InsertPiActivityDigestTemplate1796050481943
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO sec_template (name, template, description) SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM sec_template WHERE name = ?)`,
      [
        TemplateEnum.PI_ACTIVITY_DIGEST,
        PI_ACTIVITY_DIGEST_TEMPLATE_HTML,
        'PI Activity Digest email (AC-1827)',
        TemplateEnum.PI_ACTIVITY_DIGEST,
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM sec_template WHERE name = ?`, [
      TemplateEnum.PI_ACTIVITY_DIGEST,
    ]);
  }
}
