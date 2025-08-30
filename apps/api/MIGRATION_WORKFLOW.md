# Database Migration Workflow

## Overview

This document outlines the proper workflow for managing database schema changes in the OLGulve Project Manager using Prisma migrations.

## Current Status

✅ **Database Migration Status**: FIXED (as of August 26, 2025)
- Database schema was originally created using `prisma db push`
- 10 existing migrations have been marked as applied using `prisma migrate resolve --applied`
- Migration history is now properly tracked in the `_prisma_migrations` table

## Migration Commands Reference

### Development Workflow

#### 1. Making Schema Changes
```bash
# Edit the schema file
nano prisma/schema.prisma

# Create and apply migration in development
npx prisma migrate dev --name describe_your_changes

# This command will:
# - Create a new migration file
# - Apply it to the database
# - Regenerate Prisma Client
```

#### 2. Checking Migration Status
```bash
# View current migration status
npx prisma migrate status

# Should show: "Database schema is up to date!"
```

#### 3. Resetting Database (Development Only)
```bash
# ⚠️ DANGER: This will delete all data
npx prisma migrate reset

# Use only in development when you need a clean slate
```

### Production Deployment

#### 1. Apply Migrations in Production
```bash
# Apply pending migrations (production safe)
npx prisma migrate deploy

# This command:
# - Only applies migrations, doesn't create them
# - Is safe for production use
# - Will fail if schema drift is detected
```

#### 2. Verify Deployment
```bash
# Check status after deployment
npx prisma migrate status
```

## Best Practices

### ✅ DO's

1. **Always use migrations for schema changes**
   ```bash
   npx prisma migrate dev --name add_user_preferences
   ```

2. **Use descriptive migration names**
   - ✅ `add_user_preferences_table`
   - ✅ `update_project_status_enum`
   - ❌ `fix_stuff`
   - ❌ `update`

3. **Test migrations in development first**
   - Make changes in development
   - Test with real data
   - Then deploy to production

4. **Review generated migration SQL**
   - Check the generated migration file in `prisma/migrations/`
   - Ensure it matches your intentions
   - Look for potential data loss operations

5. **Backup before major migrations**
   ```bash
   # Create backup before running migrations
   pg_dump database_name > backup_before_migration.sql
   ```

### ❌ DON'Ts

1. **Never use `prisma db push` in production**
   - This bypasses migration history
   - Can cause schema drift
   - Makes rollbacks difficult

2. **Don't edit existing migration files**
   - Once applied, migrations should be immutable
   - Create new migrations for corrections

3. **Don't skip migration testing**
   - Always test migrations with sample data
   - Consider data migration implications

4. **Don't mix `migrate` and `db push`**
   - Choose one approach and stick to it
   - We're now using migrations exclusively

## Common Scenarios

### Adding a New Table
```bash
# 1. Add model to schema.prisma
# 2. Create migration
npx prisma migrate dev --name add_notifications_table
```

### Modifying Existing Table
```bash
# 1. Update model in schema.prisma
# 2. Create migration with data preservation in mind
npx prisma migrate dev --name add_user_avatar_field
```

### Adding/Modifying Indexes
```bash
# 1. Update @@index declarations in schema.prisma
# 2. Create migration
npx prisma migrate dev --name optimize_user_queries
```

### Handling Breaking Changes

For breaking changes (removing columns, changing types, etc.):

1. **Multi-step approach**:
   - Step 1: Add new column alongside old
   - Step 2: Migrate data from old to new column
   - Step 3: Update application code to use new column
   - Step 4: Remove old column

2. **Example - Renaming a column**:
   ```bash
   # Step 1: Add new column
   npx prisma migrate dev --name add_new_column_name
   
   # Step 2: Data migration (custom SQL in migration file)
   # Step 3: Deploy application changes
   # Step 4: Remove old column
   npx prisma migrate dev --name remove_old_column_name
   ```

## Troubleshooting

### Schema Drift Detected
```bash
# If you see schema drift warnings:
# 1. Check what's different
npx prisma db pull --print

# 2. If intentional, create migration to match
npx prisma migrate dev --name sync_schema_changes

# 3. If unintentional, investigate and fix
```

### Migration Failed
```bash
# 1. Check the error message carefully
# 2. Fix the issue (data conflicts, etc.)
# 3. Try applying again
npx prisma migrate dev

# 4. For production, you might need to resolve manually:
npx prisma migrate resolve --applied migration_name  # If partially applied
npx prisma migrate resolve --rolled-back migration_name  # If needs rollback
```

### Rolling Back Migrations

Prisma doesn't have automatic rollback. For rollbacks:

1. **Create a new migration** that undoes the changes
2. **Restore from backup** if data loss occurred
3. **Manual database changes** + `prisma migrate resolve` (advanced)

## Environment Setup

### Required Environment Variables

```bash
# .env file
DATABASE_URL="postgresql://user:password@localhost:5433/olgulve_db"
DIRECT_DATABASE_URL="postgresql://user:password@localhost:5433/olgulve_db"
```

### CI/CD Pipeline Integration

```yaml
# Example GitHub Actions step
- name: Run database migrations
  run: |
    cd apps/api
    npx prisma migrate deploy
  env:
    DATABASE_URL: ${{ secrets.DATABASE_URL }}
```

## Migration History

The following migrations have been applied to establish the current baseline:

1. `20250817001022_initial_schema` - Core tables (users, projects, documents, etc.)
2. `20250818_time_tracking` - Time tracking functionality
3. `20250823_room_specification_integration` - Room specification integration
4. `20250824164954_add_flooring_estimation_system` - Flooring estimation system
5. `20250825000000_add_crm_scoring_and_attribution` - CRM scoring and attribution
6. `20250825120000_add_financial_reporting_system` - Financial reporting system
7. `20250825120000_add_nurturing_campaigns_and_funnel_analytics` - Nurturing campaigns
8. `20250825_add_annotation_system` - Annotation system for AI/ML
9. `20250825_add_compliance_audit_system` - Compliance and audit system
10. `20250826034522_add_missing_columns` - Missing columns and fixes

## Support and Resources

- [Prisma Migrate Documentation](https://www.prisma.io/docs/concepts/components/prisma-migrate)
- [PostgreSQL Migration Best Practices](https://www.postgresql.org/docs/current/ddl-alter.html)
- Project-specific migration history in `apps/api/prisma/migrations/`

---

**Last Updated**: August 26, 2025  
**Status**: ✅ Migration system properly configured and operational