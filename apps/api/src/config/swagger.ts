import swaggerJsdoc from 'swagger-jsdoc';
const version = '1.0.0'; // Version hardcoded to avoid import issues

const swaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: 'OLGulve Project Manager API',
    version,
    description: 'API documentation for the OLGulve Project Management System',
    contact: {
      name: 'API Support',
      email: 'support@olgulve.com'
    }
  },
  servers: [
    {
      url: 'http://localhost:3000/api',
      description: 'Local development server'
    }
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    }
  },
  security: [
    {
      bearerAuth: []
    }
  ]
};

const options = {
  swaggerDefinition,
  apis: [
    './src/routes/*.ts',
    './src/routes/**/*.ts'
  ]
};

const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;