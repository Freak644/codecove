export async function withTransaction(pool, work) {
    const connection = await pool.getConnection();
    let reusable = false;
    try {
        await connection.beginTransaction();
        let result;
        try {
            result = await work(connection);
        } catch (error) {
            await connection.rollback();
            reusable = true;
            throw error;
        }
        await connection.commit();
        reusable = true;
        return result;
    } finally {
        if (reusable) connection.release();
        else connection.destroy();
    }
}
