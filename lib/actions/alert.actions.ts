'use server';

import { connectToDatabase } from '@/database/mongoose';
import { Alert } from '@/database/models/alert.model';
import { requireUserId } from '@/lib/better-auth/session';
import {
    optionalBoolean,
    requireObjectId,
    requireParams,
    requirePositiveNumber,
    requireString,
    requireSymbol,
} from '@/lib/validation';
import { revalidatePath } from 'next/cache';
import { isValidTelegramChatId } from '@/lib/telegram';

// Only blocks creating new alerts; existing ones are untouched.
const MAX_ACTIVE_ALERTS = 200;

// Identity always comes from the session. requireUserId() and the argument
// checks stay outside the try blocks so they reject instead of returning
// empty results.

// Create a new alert
export async function createAlert(params: {
    symbol: string;
    targetPrice: number;
    condition: 'ABOVE' | 'BELOW';
    notifyEmail?: boolean;
    notifyTelegram?: boolean;
    telegramChatId?: string;
}) {
    const userId = await requireUserId();

    const input = requireParams(params);
    const symbol = requireSymbol(input.symbol);
    const targetPrice = requirePositiveNumber(input.targetPrice, 'target price');
    const condition = input.condition;
    if (condition !== 'ABOVE' && condition !== 'BELOW') {
        throw new Error('Invalid condition');
    }
    const notifyEmail = optionalBoolean(input.notifyEmail, 'notifyEmail', true);
    const notifyTelegram = optionalBoolean(input.notifyTelegram, 'notifyTelegram', false);

    if (!notifyEmail && !notifyTelegram) {
        throw new Error('Choose at least one notification channel');
    }

    let telegramChatId: string | undefined;
    if (notifyTelegram) {
        telegramChatId = requireString(input.telegramChatId, 'Telegram chat ID', 64).trim();
        if (!isValidTelegramChatId(telegramChatId)) {
            throw new Error('A valid Telegram chat ID is required for Telegram alerts');
        }
    }

    try {
        await connectToDatabase();

        const activeAlerts = await Alert.countDocuments({
            userId,
            active: true,
            triggered: false,
            expiresAt: { $gt: new Date() },
        });
        if (activeAlerts >= MAX_ACTIVE_ALERTS) {
            throw new Error(`Active alert limit of ${MAX_ACTIVE_ALERTS} reached`);
        }

        const newAlert = await Alert.create({
            userId,
            symbol,
            targetPrice,
            condition,
            notifyEmail,
            notifyTelegram,
            telegramChatId,
            active: true,
            // expiresAt handled by default value in schema
        });
        revalidatePath('/watchlist');
        return JSON.parse(JSON.stringify(newAlert));
    } catch (error) {
        console.error('Error creating alert:', error);
        throw new Error('Failed to create alert');
    }
}

// Get all alerts for the signed-in user
export async function getUserAlerts() {
    const userId = await requireUserId();

    try {
        await connectToDatabase();
        const alerts = await Alert.find({ userId }).sort({ createdAt: -1 });
        return JSON.parse(JSON.stringify(alerts));
    } catch (error) {
        console.error('Error fetching alerts:', error);
        return [];
    }
}

// Delete one of the signed-in user's alerts
export async function deleteAlert(alertId: string) {
    const userId = await requireUserId();
    const _id = requireObjectId(alertId, 'alert ID');

    let deleted;
    try {
        await connectToDatabase();
        // Matching on userId means another user's alert is simply not found
        deleted = await Alert.findOneAndDelete({ _id, userId });
    } catch (error) {
        console.error('Error deleting alert:', error);
        throw new Error('Failed to delete alert');
    }

    if (!deleted) {
        throw new Error('Alert not found');
    }

    revalidatePath('/watchlist');
    return { success: true };
}
