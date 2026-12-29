import { inngest } from "@/lib/inngest/client";
import { NonRetriableError } from "inngest";
import { NEWS_SUMMARY_EMAIL_PROMPT, PERSONALIZED_WELCOME_EMAIL_PROMPT } from "@/lib/inngest/prompts";
import { sendNewsSummaryEmail, sendWelcomeEmail } from "@/lib/nodemailer";
import { getNews } from "@/lib/actions/finnhub.actions";
import { getFormattedTodayDate } from "@/lib/utils";
import { callAIProviderWithFallback } from "@/lib/ai-provider";

export const sendSignUpEmail = inngest.createFunction(
    { id: 'sign-up-email' }, [{ event: 'app/user.created' }],
    async ({ event, step }) => {
        const userProfile = `
            - Country: ${event.data.country}
            - Investment goals: ${event.data.investmentGoals}
            - Risk tolerance: ${event.data.riskTolerance}
            - Preferred industry: ${event.data.preferredIndustry}
        `

        const prompt = PERSONALIZED_WELCOME_EMAIL_PROMPT.replace('{{userProfile}}', userProfile)


        const introText = await step.run('generate-welcome-intro', async () => {
            try {
                return await callAIProviderWithFallback(prompt);
            } catch (error) {
                console.error("⚠️ All AI providers failed for welcome email", error);
                return 'Thanks for joining Openstock. You now have the tools to track markets and make smarter moves.';
            }
        });

        await step.run('send-welcome-email', async () => {
            try {

                const { data: { email, name } } = event;
                // introText is already a plain string from the AI provider

                console.log('📧 Attempting to send welcome email');
                const result = await sendWelcomeEmail({ email, name, intro: introText });
                console.log('✅ Welcome email sent successfully');
                return result;
            } catch (error) {
                console.error('❌ Error sending welcome email:', error);
                throw error;
            }
        })

        // Add the new user to Kit (tag "OpenStock users") so the weekly newsletter reaches them.
        // Skipped if Kit isn't configured; any other error fails the run and alerts Telegram.
        await step.run('add-to-kit', async () => {
            if (!process.env.KIT_API_KEY || !process.env.KIT_API_SECRET) {
                return { skipped: true, reason: 'KIT_API_KEY or KIT_API_SECRET is not set' };
            }
            const { kit } = await import("@/lib/kit");
            const { data: { email, name } } = event;
            const firstName = String(name ?? '').trim().split(' ')[0];
            return await kit.tagSubscriber(email, firstName);
        })

        return {
            success: true,
            message: 'Welcome email sent successfully'
        }
    }
)

// Rename to Weekly
export const sendWeeklyNewsSummary = inngest.createFunction(
    { id: 'weekly-news-summary' }, [{ event: 'app/send.weekly.news' }, { cron: '0 9 * * 1' }], // Every Monday at 9AM
    async ({ step }) => {
        // Step 1: Fetch General Market News
        const articles = await step.run('fetch-general-news', async () => {
            const { getNews } = await import("@/lib/actions/finnhub.actions");
            const news = await getNews();
            // Ideally getNews would accept range, but getting latest 10 is good for summary
            return (news || []).slice(0, 10);
        });

        if (!articles || articles.length === 0) {
            return { message: 'No news available to summarize.' };
        }

        // Doing AI step outside 'run' to use Inngest AI wrapper features properly
        const prompt = NEWS_SUMMARY_EMAIL_PROMPT.replace('{{newsData}}', JSON.stringify(articles, null, 2))
            .replace('daily', 'weekly')
            .replace('Daily', 'Weekly');


        const summaryText = await step.run('generate-news-summary', async () => {
            try {
                return await callAIProviderWithFallback(prompt);
            } catch (error) {
                console.error("⚠️ All AI providers failed for news summary", error);
                return 'Market is moving. Log in to see more.';
            }
        });

        // Step 3: Send Broadcast via Kit
        await step.run('send-kit-broadcast', async () => {
            const { kit } = await import("@/lib/kit");
            const { getFormattedTodayDate } = await import("@/lib/utils");

            // Fetch subscribers for verification log
            try {
                const subData = await kit.listSubscribers();
                const subscriberList = subData.subscribers || [];
                const confirmedCount = subscriberList.filter((s: any) => s.state === 'active').length;

                console.log(`📋 Target Audience: Found ${subData.total_subscribers} total subscribers in Kit.`);
                console.log(`✅ Confirmed (Active) Subscribers receiving email: ${confirmedCount}`);

            } catch (e) {
                console.warn("Could not list subscribers for logging:", e);
            }

            const date = getFormattedTodayDate();
            const subject = `📈 Weekly Market Summary - ${date}`;

            // --- HTML EMAIL TEMPLATE ---
            // Using inline styles for compatibility. Accent Color: Teal (#20c997)
            const logoUrl = "https://raw.githubusercontent.com/ravixalgorithm/OpenStock/main/public/assets/images/logo.png";

            const content = `
            <!DOCTYPE html>
            <html>
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>${subject}</title>
            </head>
            <body style="margin: 0; padding: 0; background-color: #000000; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
                
                <!-- Main Container -->
                <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #000000; padding: 20px;">
                    <tr>
                        <td align="center">
                            
                            <!-- Content Wrapper with Teal Border -->
                            <div style="max-width: 600px; width: 100%; border: 2px dashed #20c997; border-radius: 4px; padding: 2px;"> 
                                <div style="background-color: #000000; padding: 30px 20px;">
                                    
                                    <!-- Header / Logo -->
                                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 30px;">
                                        <tr>
                                            <td style="border-bottom: 1px dashed #333; padding-bottom: 20px;">
                                                 <h2 style="margin: 0; font-size: 24px; font-weight: 700; color: #ffffff; display: flex; align-items: center;">
                                                    <span style="color: #20c997; margin-right: 10px;">📊</span> OpenStock
                                                 </h2>
                                            </td>
                                        </tr>
                                    </table>

                                    <!-- Date & Title -->
                                    <div style="margin-bottom: 30px;">
                                        <h1 style="margin: 0 0 10px 0; font-size: 28px; font-weight: 700; color: #ffffff; line-height: 1.2;">Weekly Market News</h1>
                                        <p style="margin: 0; color: #888888; font-size: 16px;">${date}</p>
                                    </div>

                                    <!-- AI Summary Content -->
                                    <div style="text-align: left;">
                                        ${summaryText
                    .replace(/<h3/g, '<h3 style="color: #ffffff; margin-top: 30px; margin-bottom: 15px; font-size: 20px;"')
                    .replace(/<div class="dark-info-box"/g, '<div style="background-color: #1e1e1e; padding: 20px; border-radius: 8px; margin-bottom: 25px;"')
                    .replace(/<h4/g, '<h4 style="color: #ffffff; margin-top: 0; margin-bottom: 15px; font-size: 18px; line-height: 1.4;"')
                    .replace(/<ul/g, '<ul style="padding-left: 0; list-style-type: none; margin: 0 0 15px 0;"')
                    .replace(/<li/g, '<li style="margin-bottom: 12px; color: #cccccc; font-size: 16px; line-height: 1.6; display: flex;"')
                    .replace(/class="dark-text-secondary"/g, '')
                    .replace(/•/g, '<span style="color: #20c997; font-weight: bold; margin-right: 10px; font-size: 18px;">•</span>') // Teal bullets
                    .replace(/<strong style="color: #FDD458;">/g, '<strong style="color: #20c997;">') // Teal strong text
                    .replace(/<a /g, '<a style="color: #20c997; text-decoration: none; font-weight: 600;" ') // Teal links
                }
                                    </div>

                                    <!-- Footer -->
                                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 40px; border-top: 1px dashed #333; padding-top: 20px;">
                                        <tr>
                                            <td align="center" style="color: #666666; font-size: 14px; line-height: 1.5;">
                                                <p style="margin: 0 0 10px 0;">You're receiving this email because you signed up for OpenStock.</p>
                                                <p style="margin: 0;">
                                                    <a href="{{ unsubscribe_url }}" style="color: #20c997; text-decoration: underline;">Unsubscribe</a>
                                                    <span style="margin: 0 10px;">•</span>
                                                    <a href="https://my-openstock.vercel.app" style="color: #20c997; text-decoration: underline;">Visit OpenStock</a>
                                                </p>
                                                <p style="margin: 20px 0 0 0; font-size: 12px;">&copy; ${new Date().getFullYear()} OpenStock</p>
                                            </td>
                                        </tr>
                                    </table>

                                </div>
                            </div>

                        </td>
                    </tr>
                </table>
            </body>
            </html>
            `;

            // Fail closed: broadcast only to the OpenStock tag, and only as a
            // draft until KIT_BROADCAST_SEND_ENABLED=true is set after the
            // draft audience has been verified in Kit.
            const tagId = Number(process.env.KIT_SIGNUP_TAG_ID || '24061795');
            const draftOnly = process.env.KIT_BROADCAST_SEND_ENABLED !== 'true';
            console.log(`📢 Creating Weekly News Broadcast (${draftOnly ? 'draft' : 'scheduled send'}) for Kit tag ${tagId}`);
            const broadcastResult = await kit.sendBroadcast(subject, content, { tagIds: [tagId], draftOnly });
            console.log("👉 Kit broadcast created:", JSON.stringify({
                id: broadcastResult?.broadcast?.id ?? null,
                status: broadcastResult?.broadcast?.status ?? null,
                draftOnly,
            }));
            return { success: true, kitResponse: broadcastResult };
        })

        return { success: true, message: 'Weekly news broadcast sent' }
    }
)

export const checkStockAlerts = inngest.createFunction(
    { id: 'check-stock-alerts' }, [{ cron: '*/5 * * * *' }], // Run every 5 minutes
    async ({ step }) => {
        // Step 1: Fetch active alerts
        const activeAlerts = await step.run('fetch-active-alerts', async () => {
            // Dynamic import to avoid circular dep issues if any, or just standard import
            const { connectToDatabase } = await import("@/database/mongoose");
            const { Alert } = await import("@/database/models/alert.model");

            await connectToDatabase();
            const now = new Date();

            return await Alert.find({
                active: true,
                triggered: false,
                expiresAt: { $gt: now }
            }).lean();
        });

        if (!activeAlerts || activeAlerts.length === 0) {
            return { message: 'No active alerts to check.' };
        }

        // Step 2: Group by symbol
        const symbols = [...new Set(activeAlerts.map((a: any) => a.symbol))];

        // Step 3: Fetch prices
        const prices = await step.run('fetch-prices', async () => {
            const { getQuote } = await import("@/lib/actions/finnhub.actions");
            const priceMap: Record<string, number> = {};

            // Process in chunks to be safe
            for (const sym of symbols) {
                try {
                    const quote = await getQuote(sym as string);
                    if (quote && quote.c) {
                        priceMap[sym as string] = quote.c;
                    }
                } catch (e) {
                    console.error(`Failed to fetch price for ${sym}`, e);
                }
            }
            return priceMap;
        });

        // Step 4: Check conditions
        type TriggeredAlert = { alert: any; currentPrice: number };
        const triggeredAlerts: TriggeredAlert[] = [];

        for (const alert of activeAlerts as any[]) {
            const currentPrice = prices[alert.symbol];
            if (!currentPrice) continue;

            let isTriggered = false;
            // Simple check
            if (alert.condition === 'ABOVE' && currentPrice >= alert.targetPrice) {
                isTriggered = true;
            } else if (alert.condition === 'BELOW' && currentPrice <= alert.targetPrice) {
                isTriggered = true;
            }

            if (isTriggered) {
                triggeredAlerts.push({ alert, currentPrice });
            }
        }

        // Step 5: Mark alerts as triggered first, so a delivery problem can never
        // cause the same alert to fire again on the next 5-minute run.
        if (triggeredAlerts.length > 0) {
            await step.run('mark-alerts-triggered', async () => {
                const { connectToDatabase } = await import("@/database/mongoose");
                const { Alert } = await import("@/database/models/alert.model");
                await connectToDatabase();

                for (const { alert, currentPrice } of triggeredAlerts) {
                    console.log(`🚀 ALERT FIRED: ${alert.symbol} is ${currentPrice} (${alert.condition} ${alert.targetPrice})`);
                    await Alert.findByIdAndUpdate(alert._id, {
                        triggered: true,
                        active: false,
                        triggeredAt: new Date(),
                        triggeredPrice: currentPrice,
                    });
                }
            });

            // Step 6: Notify through each channel the user picked (one step per channel,
            // so a retry never re-sends on a channel that already succeeded).
            const failures: string[] = [];
            const appUrl = (process.env.BETTER_AUTH_URL || 'https://my-openstock.vercel.app').replace(/\/$/, '');

            for (const { alert, currentPrice } of triggeredAlerts) {
                const id = String(alert._id);
                const wantsEmail = alert.notifyEmail !== false; // older alerts default to email
                const wantsTelegram = alert.notifyTelegram === true && Boolean(alert.telegramChatId);

                if (wantsEmail) {
                    try {
                        await step.run(`email-alert-${id}`, async () => {
                            const { connectToDatabase } = await import("@/database/mongoose");
                            const { sendPriceAlertEmail } = await import("@/lib/nodemailer");
                            const mongoose = await connectToDatabase();
                            const db = mongoose.connection.db;
                            if (!db) throw new Error('Mongoose connection not connected');

                            const userFilter = mongoose.Types.ObjectId.isValid(alert.userId)
                                ? { $or: [{ _id: new mongoose.Types.ObjectId(alert.userId) }, { id: alert.userId }] }
                                : { id: alert.userId };
                            const user = await db.collection('user').findOne(userFilter, { projection: { email: 1 } });
                            if (!user?.email) throw new Error(`No email found for user ${alert.userId}`);

                            return await sendPriceAlertEmail({
                                email: user.email,
                                symbol: alert.symbol,
                                condition: alert.condition,
                                currentPrice,
                                targetPrice: alert.targetPrice,
                            });
                        });
                    } catch (error) {
                        console.error(`❌ Price alert email failed for ${alert.symbol}`, error);
                        failures.push(`email ${alert.symbol} (${id})`);
                    }
                }

                if (wantsTelegram) {
                    try {
                        await step.run(`telegram-alert-${id}`, async () => {
                            const { sendTelegramMessage, escapeTelegramHtml: esc } = await import("@/lib/telegram");
                            const direction = alert.condition === 'ABOVE' ? 'above' : 'below';
                            const icon = alert.condition === 'ABOVE' ? '📈' : '📉';
                            const text = [
                                `${icon} <b>Price alert: ${esc(alert.symbol)}</b>`,
                                `${esc(alert.symbol)} is now <b>$${currentPrice.toFixed(2)}</b>, ${direction} your target of <b>$${Number(alert.targetPrice).toFixed(2)}</b>.`,
                                `<a href="${esc(appUrl)}/stocks/${encodeURIComponent(alert.symbol)}">Open ${esc(alert.symbol)} in OpenStock</a>`,
                            ].join('\n');
                            return await sendTelegramMessage(String(alert.telegramChatId), text);
                        });
                    } catch (error) {
                        console.error(`❌ Price alert Telegram message failed for ${alert.symbol}`, error);
                        failures.push(`telegram ${alert.symbol} (${id})`);
                    }
                }
            }

            if (failures.length > 0) {
                // Fail once (no retries) so the failure notifier reports it on Telegram.
                throw new NonRetriableError(`Price alert delivery failed: ${failures.join(', ')}`);
            }
        }

        return {
            processed: activeAlerts.length,
            triggered: triggeredAlerts.length
        };
    }
);

