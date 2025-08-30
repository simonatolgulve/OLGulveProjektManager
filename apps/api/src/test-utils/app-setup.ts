import express from 'express';
import cors from 'cors';
import customerPortalRouter from '../routes/customer-portal';
import { errorHandler } from '../middleware/error-handler';

const app = express();

// Basic middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api/customer-portal', customerPortalRouter);

// Error handling
app.use(errorHandler);

export { app };