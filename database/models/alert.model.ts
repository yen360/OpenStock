import { Schema, model, models, type Document, type Model } from 'mongoose';

export interface IAlert extends Document {
    userId: string;
    symbol: string;
    targetPrice: number;
    condition: 'ABOVE' | 'BELOW';
    active: boolean;
    triggered: boolean;
    expiresAt: Date;
    createdAt: Date;
    notifyEmail: boolean;
    notifyTelegram: boolean;
    telegramChatId?: string;
    triggeredAt?: Date;
    triggeredPrice?: number;
}

// An alert after a JSON round trip (server action result or Inngest step output),
// so the ID and dates are strings. Optional fields may be missing on alerts
// saved before those fields were added.
export type SerializedAlert = {
    _id: string;
    userId: string;
    symbol: string;
    targetPrice: number;
    condition: 'ABOVE' | 'BELOW';
    active: boolean;
    triggered: boolean;
    createdAt: string;
    expiresAt?: string;
    notifyEmail?: boolean;
    notifyTelegram?: boolean;
    telegramChatId?: string;
    triggeredAt?: string;
    triggeredPrice?: number;
};

const AlertSchema = new Schema<IAlert>(
    {
        userId: { type: String, required: true, index: true },
        symbol: { type: String, required: true, uppercase: true, trim: true },
        targetPrice: { type: Number, required: true },
        condition: { type: String, enum: ['ABOVE', 'BELOW'], required: true },
        active: { type: Boolean, default: true },
        triggered: { type: Boolean, default: false },
        expiresAt: {
            type: Date,
            default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), // 90 days from now
        },
        createdAt: { type: Date, default: Date.now },
        notifyEmail: { type: Boolean, default: true },
        notifyTelegram: { type: Boolean, default: false },
        telegramChatId: { type: String, trim: true },
        triggeredAt: { type: Date },
        triggeredPrice: { type: Number },
    },
    { timestamps: true }
);

export const Alert: Model<IAlert> = (models?.Alert as Model<IAlert>) || model<IAlert>('Alert', AlertSchema);
