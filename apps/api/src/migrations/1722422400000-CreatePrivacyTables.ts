import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class CreatePrivacyTables1722422400000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Consent Records Table
    await queryRunner.createTable(new Table({
      name: 'consent_records',
      columns: [
        {
          name: 'id',
          type: 'uuid',
          isPrimary: true,
          generationStrategy: 'uuid',
          default: 'uuid_generate_v4()'
        },
        {
          name: 'user_id',
          type: 'uuid',
          isNullable: false
        },
        {
          name: 'consent_type',
          type: 'varchar',
          length: '50',
          isNullable: false
        },
        {
          name: 'granted',
          type: 'boolean',
          default: false
        },
        {
          name: 'version',
          type: 'varchar',
          length: '10',
          isNullable: false
        },
        {
          name: 'ip_address',
          type: 'inet',
          isNullable: true
        },
        {
          name: 'user_agent',
          type: 'text',
          isNullable: true
        },
        {
          name: 'created_at',
          type: 'timestamp',
          default: 'now()',
          isNullable: false
        },
        {
          name: 'expires_at',
          type: 'timestamp',
          isNullable: true
        },
        {
          name: 'revoked_at',
          type: 'timestamp',
          isNullable: true
        }
      ],
      foreignKeys: [
        {
          columnNames: ['user_id'],
          referencedTableName: 'users',
          referencedColumnNames: ['id'],
          onDelete: 'CASCADE'
        }
      ],
      indices: [
        {
          name: 'IDX_consent_records_user_type',
          columnNames: ['user_id', 'consent_type']
        }
      ]
    }));

    // Data Processing Activities Table
    await queryRunner.createTable(new Table({
      name: 'data_processing_activities',
      columns: [
        {
          name: 'id',
          type: 'uuid',
          isPrimary: true,
          generationStrategy: 'uuid',
          default: 'uuid_generate_v4()'
        },
        {
          name: 'purpose',
          type: 'text',
          isNullable: false
        },
        {
          name: 'legal_basis',
          type: 'varchar',
          length: '50',
          isNullable: false
        },
        {
          name: 'data_categories',
          type: 'text[]',
          isNullable: true
        },
        {
          name: 'retention_period',
          type: 'interval',
          isNullable: true
        },
        {
          name: 'created_at',
          type: 'timestamp',
          default: 'now()',
          isNullable: false
        },
        {
          name: 'updated_at',
          type: 'timestamp',
          default: 'now()',
          isNullable: false
        }
      ]
    }));

    // Security Incidents Table
    await queryRunner.createTable(new Table({
      name: 'security_incidents',
      columns: [
        {
          name: 'id',
          type: 'uuid',
          isPrimary: true,
          generationStrategy: 'uuid',
          default: 'uuid_generate_v4()'
        },
        {
          name: 'severity',
          type: 'enum',
          enum: ['low', 'medium', 'high', 'critical'],
          isNullable: false
        },
        {
          name: 'type',
          type: 'varchar',
          length: '100',
          isNullable: false
        },
        {
          name: 'impacted_users',
          type: 'integer',
          default: 0
        },
        {
          name: 'data_types_exposed',
          type: 'text[]',
          isNullable: true
        },
        {
          name: 'root_cause',
          type: 'text',
          isNullable: true
        },
        {
          name: 'detected_at',
          type: 'timestamp',
          default: 'now()',
          isNullable: false
        },
        {
          name: 'notification_sent_at',
          type: 'timestamp',
          isNullable: true
        }
      ]
    }));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('security_incidents');
    await queryRunner.dropTable('data_processing_activities');
    await queryRunner.dropTable('consent_records');
  }
}