'use server';

import { connectToDatabase } from '@/database/mongoose';
import { Watchlist } from '@/database/models/watchlist.model';
import { requireUserId } from '@/lib/better-auth/session';
import { requireString, requireSymbol } from '@/lib/validation';
import { revalidatePath } from 'next/cache';

// Only blocks adding new symbols; larger existing watchlists keep working.
const MAX_WATCHLIST_ITEMS = 500;

// Identity always comes from the session. requireUserId() and the argument
// checks stay outside the try blocks so they reject instead of returning
// empty results.

// -- CRUD Operations --

export async function addToWatchlist(symbol: string, company: string) {
    const userId = await requireUserId();
    const cleanSymbol = requireSymbol(symbol);
    const cleanCompany = requireString(company, 'company', 200);

    try {
        await connectToDatabase();

        const alreadyAdded = await Watchlist.exists({ userId, symbol: cleanSymbol });
        if (!alreadyAdded && (await Watchlist.countDocuments({ userId })) >= MAX_WATCHLIST_ITEMS) {
            throw new Error(`Watchlist limit of ${MAX_WATCHLIST_ITEMS} reached`);
        }

        // Upsert to avoid duplicates/errors if it already exists
        const newItem = await Watchlist.findOneAndUpdate(
            { userId, symbol: cleanSymbol },
            {
                userId,
                symbol: cleanSymbol,
                company: cleanCompany,
                addedAt: new Date()
            },
            { upsert: true, new: true }
        );

        revalidatePath('/watchlist');
        return JSON.parse(JSON.stringify(newItem));
    } catch (error) {
        console.error('Error adding to watchlist:', error);
        throw new Error('Failed to add to watchlist');
    }
}

export async function removeFromWatchlist(symbol: string) {
    const userId = await requireUserId();
    // Any plain string is safe to match on, so items saved before symbols were
    // validated can still be removed.
    const cleanSymbol = requireString(symbol, 'symbol', 500).toUpperCase();

    try {
        await connectToDatabase();
        await Watchlist.findOneAndDelete({ userId, symbol: cleanSymbol });
        revalidatePath('/watchlist');
        revalidatePath('/'); // In case it's used elsewhere
        return { success: true };
    } catch (error) {
        console.error('Error removing from watchlist:', error);
        throw new Error('Failed to remove from watchlist');
    }
}

export async function getUserWatchlist() {
    const userId = await requireUserId();

    try {
        await connectToDatabase();
        const watchlist = await Watchlist.find({ userId }).sort({ addedAt: -1 });
        return JSON.parse(JSON.stringify(watchlist));
    } catch (error) {
        console.error('Error fetching watchlist:', error);
        return [];
    }
}

// Check if a symbol is in the user's watchlist
export async function isStockInWatchlist(symbol: string) {
    const userId = await requireUserId();
    const cleanSymbol = requireSymbol(symbol);

    try {
        await connectToDatabase();
        const item = await Watchlist.findOne({ userId, symbol: cleanSymbol });
        return !!item;
    } catch (error) {
        console.error('Error checking watchlist status:', error);
        return false;
    }
}
