#!/bin/bash

# Script to fix all PrismaClient instantiations to use singleton

echo "Fixing PrismaClient instances to use singleton..."

# Files to fix (excluding test files and the singleton itself)
FILES_TO_FIX=$(grep -r "new PrismaClient()" src --include="*.ts" | grep -v "lib/prisma.ts" | grep -v ".test.ts" | grep -v ".spec.ts" | cut -d: -f1 | sort | uniq)

for file in $FILES_TO_FIX; do
    echo "Fixing: $file"
    
    # Check if import already exists
    if grep -q "import { prisma } from" "$file"; then
        echo "  Already imports prisma singleton, skipping import addition"
    else
        # Add import for prisma singleton after the last import statement
        # Find the line number of the last import
        last_import_line=$(grep -n "^import " "$file" | tail -1 | cut -d: -f1)
        
        if [ ! -z "$last_import_line" ]; then
            # Calculate relative path from file to lib/prisma.ts
            file_dir=$(dirname "$file")
            relative_path=$(realpath --relative-to="$file_dir" "src/lib/prisma.ts")
            relative_path="${relative_path%.ts}"
            
            # Insert the import after the last import
            sed -i "${last_import_line}a\\import { prisma } from '${relative_path}';" "$file"
            echo "  Added import statement"
        fi
    fi
    
    # Replace 'const prisma = new PrismaClient()' with comment
    sed -i "s/const prisma = new PrismaClient();/\/\/ Using singleton prisma instance from lib\/prisma/" "$file"
    
    # Replace 'this.prisma = new PrismaClient()' with 'this.prisma = prisma'
    sed -i "s/this\.prisma = new PrismaClient();/this.prisma = prisma;/" "$file"
    
    echo "  Fixed PrismaClient instantiation"
done

echo "Done! Fixed $(echo "$FILES_TO_FIX" | wc -l) files"